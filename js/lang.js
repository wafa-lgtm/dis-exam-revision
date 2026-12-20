/* Parser for the Java and C subsets used in the labs. Produces one small AST for both languages. */
const Lang = (() => {
  class CompileError extends Error {
    constructor(msg, line, file) { super(msg); this.line = line; this.file = file; }
  }

  /* ---------- tokenizer ---------- */
  const OPS = ['>>>=', '<<=', '>>=', '...', '->', '::', '++', '--', '&&', '||', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<'];
  function tokenize(src, file) {
    const out = []; let i = 0, line = 1; const n = src.length;
    const esc = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'", a: '\x07', b: '\b' };
    const err = m => { throw new CompileError(m, line, file); };
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') {
        const s = line; i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
        if (i >= n) { line = s; err('unclosed comment'); }
        i += 2; continue;
      }
      if (c === '"' || c === "'") {
        let s = '', j = i + 1;
        while (j < n && src[j] !== c) {
          if (src[j] === '\n') err(c === '"' ? 'unclosed string literal' : 'unclosed character literal');
          if (src[j] === '\\') {
            j++;
            if (src[j] === 'u') { s += String.fromCharCode(parseInt(src.substr(j + 1, 4), 16)); j += 5; continue; }
            if (!(src[j] in esc)) err('illegal escape character');
            s += esc[src[j]]; j++;
          } else s += src[j++];
        }
        if (j >= n) err(c === '"' ? 'unclosed string literal' : 'unclosed character literal');
        if (c === "'" && s.length !== 1) err('unclosed character literal (single quotes hold exactly one character; use "…" for text)');
        out.push({ t: c === '"' ? 'str' : 'chr', v: s, line }); i = j + 1; continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        let m = /^0[xX][0-9a-fA-F_]+[uUlL]*/.exec(src.slice(i, i + 40));
        if (m) { out.push({ t: 'num', v: parseInt(m[0].replace(/[_uUlL]/g, '')), dbl: false, line }); i += m[0].length; continue; }
        m = /^(\d[\d_]*)?(\.\d+|\.(?![\w.]))?([eE][+-]?\d+)?[fFdDlLuU]*/.exec(src.slice(i, i + 60));
        const raw = m[0].replace(/_/g, ''), dbl = /[.eE]/.test(raw) || /[fFdD]$/.test(raw);
        out.push({ t: 'num', v: parseFloat(raw), dbl, line, long: /[lL]/.test(raw) }); i += m[0].length; continue;
      }
      if (/[A-Za-z_$]/.test(c)) {
        let j = i + 1; while (j < n && /[\w$]/.test(src[j])) j++;
        out.push({ t: 'id', v: src.slice(i, j), line }); i = j; continue;
      }
      let op = OPS.find(o => src.startsWith(o, i));
      if (!op) { if ('+-*/%=<>!&|^~?:;,.(){}[]@'.includes(c)) op = c; else err(`illegal character: '${c}'`); }
      out.push({ t: 'op', v: op, line, sp: /\s/.test(src[i + op.length] || '') }); i += op.length;
    }
    out.push({ t: 'eof', v: '<end of file>', line });
    return out;
  }

  /* ---------- C preprocessor (tiny) ---------- */
  function preprocess(src) {
    const defs = Object.create(null), includes = [];
    const lines = src.split('\n').map(l => {
      let m;
      if ((m = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/.exec(l))) { includes.push(m[1]); return ''; }
      if ((m = /^\s*#\s*define\s+(\w+)\s+(.+?)\s*(\/\/.*|\/\*.*\*\/\s*)?$/.exec(l))) { defs[m[1]] = m[2]; return ''; }
      if (/^\s*#/.test(l)) return '';
      return l;
    });
    return { src: lines.join('\n'), defs, includes };
  }

  const PRIM = new Set(['int', 'long', 'short', 'byte', 'char', 'boolean', 'double', 'float', 'void', 'var']);
  const CTYPES = new Set(['int', 'long', 'short', 'char', 'double', 'float', 'void', 'unsigned', 'signed', 'const', 'struct', 'static', 'extern', 'size_t', 'ssize_t', 'socklen_t', 'pthread_t', 'pid_t', 'uint16_t', 'uint32_t', 'in_addr_t', 'in_port_t', 'sa_family_t', 'bool', 'bool_t', 'CLIENT', 'SVCXPRT', 'FILE', 'time_t', 'pthread_mutex_t', 'pthread_attr_t', 'register', 'volatile', 'enum', 'intptr_t', 'uintptr_t']);
  const MODS = new Set(['public', 'private', 'protected', 'static', 'final', 'abstract', 'synchronized', 'volatile', 'transient', 'native', 'default']);
  const BIN = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, 'instanceof': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
  const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

  class Parser {
    constructor(src, lang, file, types) {
      this.lang = lang; this.file = file; this.types = new Set(types || []); this.defs = {}; this.includes = [];
      if (lang === 'c') { const p = preprocess(src); this.defs = p.defs; this.includes = p.includes; src = p.src; }
      let toks = tokenize(src, file);
      if (lang === 'c') toks = this.expand(toks);
      this.k = toks; this.p = 0;
    }
    expand(toks) {
      const cache = {}, out = [];
      const get = (name, seen) => {
        if (cache[name]) return cache[name];
        const r = []; for (const t of tokenize(this.defs[name], this.file)) {
          if (t.t === 'eof') break;
          if (t.t === 'id' && this.defs[t.v] !== undefined && Object.hasOwn(this.defs, t.v) && !seen.has(t.v)) r.push(...get(t.v, new Set([...seen, t.v]))); else r.push(t);
        }
        return cache[name] = r;
      };
      for (const t of toks) {
        if (t.t === 'id' && Object.hasOwn(this.defs, t.v)) for (const d of get(t.v, new Set([t.v]))) out.push({ ...d, line: t.line }); else out.push(t);
      }
      return out;
    }
    get c() { return this.k[this.p]; }
    pk(n = 1) { return this.k[Math.min(this.p + n, this.k.length - 1)]; }
    is(v) { const c = this.c; return c.v === v && c.t !== 'str' && c.t !== 'chr'; }
    isAt(n, v) { const c = this.pk(n); return c.v === v && c.t !== 'str' && c.t !== 'chr'; }
    eat(v) { if (this.is(v)) { this.p++; return true; } return false; }
    fail(m, line) { throw new CompileError(m, line ?? this.c.line, this.file); }
    need(v) {
      if (this.eat(v)) return;
      const prev = this.k[Math.max(0, this.p - 1)];
      if (v === ';' || v === ')' || v === '}' || v === ']') this.fail(`'${v}' expected` + (this.c.t === 'eof' ? ' (reached end of file)' : ` before '${this.c.v}'`), v === '}' ? this.c.line : prev.line);
      this.fail(`'${v}' expected but found '${this.c.v}'`);
    }
    ident() { if (this.c.t !== 'id') this.fail(`name expected but found '${this.c.v}'`); return this.k[this.p++].v; }
    attempt(f) { const s = this.p; try { const r = f(); if (r) return r; } catch (e) { if (!(e instanceof CompileError)) throw e; } this.p = s; return null; }

    /* ----- types ----- */
    type() { return this.lang === 'c' ? this.ctype() : this.jtype(); }
    jtype() {
      if (this.c.t !== 'id') this.fail('type expected');
      let name = this.ident();
      while (this.is('.') && this.pk().t === 'id') { this.p++; name = this.ident(); }
      let args = null;
      if (this.is('<')) { args = []; this.p++; if (!this.is('>')) do { if (this.eat('?')) { if (this.eat('extends') || this.eat('super')) this.jtype(); args.push({ name: 'Object', dim: 0 }); } else args.push(this.jtype()); } while (this.eat(',')); this.need('>'); }
      let dim = 0; while (this.is('[') && this.isAt(1, ']')) { this.p += 2; dim++; }
      if (this.is('...')) { this.p++; dim++; }
      return { name, dim, args };
    }
    isCTypeStart() { const c = this.c; return c.t === 'id' && (CTYPES.has(c.v) || this.types.has(c.v)); }
    ctype() {
      let words = [], stat = false;
      if (!this.isCTypeStart()) this.fail(`type expected but found '${this.c.v}'`);
      while (this.c.t === 'id' && (CTYPES.has(this.c.v) || (this.types.has(this.c.v) && !words.length))) {
        const w = this.ident();
        if (w === 'static') { stat = true; continue; }
        if (['const', 'extern', 'register', 'volatile'].includes(w)) continue;
        if (w === 'struct') { const nm = this.c.t === 'id' ? this.ident() : '_anon' + this.p; words.push('struct ' + nm); if (this.is('{')) this.structBody(nm); while (this.c.t === 'id' && this.is('const')) this.p++; break; }
        words.push(w);
      }
      let name = words.join(' ');
      if (/^struct /.test(name)) name = name.slice(7); else if (/double|float/.test(name)) name = 'double'; else if (name === 'char' || name === 'unsigned char' || name === 'signed char') name = 'char'; else if (name === 'void') name = 'void'; else if (!this.types.has(name) && !['CLIENT', 'SVCXPRT', 'FILE', 'pthread_t', 'pthread_mutex_t', 'pthread_attr_t'].includes(name)) name = 'int';
      return { name, ptr: 0, stat };
    }
    structBody(nm) {
      this.need('{'); const fields = [];
      while (!this.is('}')) {
        const b = this.ctype();
        do { const t = { ...b, ptr: 0 }; while (this.eat('*')) t.ptr++; const id = this.ident(); const dims = []; while (this.eat('[')) { dims.push(this.expr()); this.need(']'); } fields.push({ id, type: t, dims }); } while (this.eat(','));
        this.need(';');
      }
      this.need('}'); (this.structs ||= Object.create(null))[nm] = fields; this.types.add(nm);
    }

    /* ----- expressions ----- */
    expr() { const e = this.assign(); if (this.lang === 'c' && this.is(',') && this.commaOk) { let r = e; while (this.eat(',')) r = { k: 'comma', a: r, b: this.assign(), line: r.line }; return r; } return e; }
    assign() {
      const line = this.c.line;
      if (this.lang === 'java') { const l = this.lambda(); if (l) return l; }
      const a = this.tern();
      if (this.c.t === 'op' && ASSIGN.has(this.c.v)) {
        const op = this.k[this.p++].v;
        if (!['name', 'field', 'index', 'arrow', 'deref'].includes(a.k)) this.fail('left side of an assignment must be a variable', line);
        return { k: 'assign', op, a, b: this.assign(), line };
      }
      return a;
    }
    lambda() {
      const line = this.c.line;
      if (this.c.t === 'id' && this.isAt(1, '->')) { const p = this.ident(); this.p++; return this.lamBody([p], line); }
      if (this.is('(')) {
        let d = 0, j = this.p; for (; j < this.k.length; j++) { const t = this.k[j]; if (t.t === 'op') { if (t.v === '(') d++; else if (t.v === ')' && --d === 0) break; } }
        const nx = this.k[j + 1];
        if (nx && nx.t === 'op' && nx.v === '->') {
          this.p++; const ps = [];
          if (!this.is(')')) do { if (this.c.t === 'id' && (this.isAt(1, ',') || this.isAt(1, ')'))) ps.push(this.ident()); else { this.jtype(); ps.push(this.ident()); } } while (this.eat(','));
          this.need(')'); this.need('->'); return this.lamBody(ps, line);
        }
      }
      return null;
    }
    lamBody(params, line) { if (this.is('{')) return { k: 'lambda', params, body: this.block(), line }; return { k: 'lambda', params, expr: this.assign(), line }; }
    tern() {
      const c = this.bin(0);
      if (this.is('?')) { const line = this.c.line; this.p++; const a = this.assign(); this.need(':'); const b = this.assign(); return { k: 'tern', c, a, b, line }; }
      return c;
    }
    bin(min) {
      let a = this.unary();
      for (;;) {
        let op = this.c.v; if (this.c.t === 'str' || this.c.t === 'chr' || this.c.t === 'num') break;
        let w = 1; if (op === '>' && this.isAt(1, '>') && !this.c.sp) { op = '>>'; w = 2; }
        const pr = Object.hasOwn(BIN, op) ? BIN[op] : 0; if (!pr || pr <= min) break;
        if (op === 'instanceof' && this.lang === 'c') break;
        const line = this.c.line; this.p += w;
        if (op === 'instanceof') { const ty = this.jtype(); let bind = null; if (this.c.t === 'id' && !this.is('instanceof')) bind = this.ident(); a = { k: 'inst', a, ty, bind, line }; continue; }
        a = { k: 'bin', op, a, b: this.bin(pr), line };
      }
      return a;
    }
    unary() {
      const t = this.c, line = t.line;
      if (t.t === 'op') {
        if (['!', '-', '+', '~'].includes(t.v)) { this.p++; return { k: 'un', op: t.v, a: this.unary(), line }; }
        if (t.v === '++' || t.v === '--') { this.p++; return { k: 'pre', op: t.v, a: this.unary(), line }; }
        if (this.lang === 'c') {
          if (t.v === '*') { this.p++; return { k: 'deref', a: this.unary(), line }; }
          if (t.v === '&') { this.p++; return { k: 'addr', a: this.unary(), line }; }
          if (t.v === '&&') this.fail("unexpected '&&'");
        }
        if (t.v === '(') { const c = this.cast(); if (c) return c; }
      }
      if (this.lang === 'c' && t.v === 'sizeof' && t.t === 'id') {
        this.p++;
        if (this.is('(')) { const s = this.p; this.p++; if (this.isCTypeStart()) { const ty = this.ctype(); while (this.eat('*')) ty.ptr++; this.need(')'); return { k: 'sizeof', ty, line }; } this.p = s; }
        return { k: 'sizeof', a: this.unary(), line };
      }
      return this.postfix(this.primary());
    }
    cast() {
      const line = this.c.line;
      if (this.lang === 'c') {
        const nx = this.pk(); if (!(nx.t === 'id' && (CTYPES.has(nx.v) || this.types.has(nx.v)))) return null;
        this.p++; const ty = this.ctype(); while (this.eat('*')) ty.ptr++;
        if (this.is('(')) { let d = 0; do { if (this.is('(')) d++; if (this.is(')')) d--; this.p++; } while (d > 0); if (this.is('(')) { d = 0; do { if (this.is('(')) d++; if (this.is(')')) d--; this.p++; } while (d > 0); } ty.ptr++; }
        this.need(')');
        if (this.is('{')) return this.postfix({ k: 'compound', ty, init: this.init(), line });
        return { k: 'cast', ty, a: this.unary(), line };
      }
      return this.attempt(() => {
        this.p++; const ty = this.jtype(); if (!this.eat(')')) return null;
        if (PRIM.has(ty.name) && !ty.dim) { return { k: 'cast', ty, a: this.unary(), line }; }
        const c = this.c;
        if (c.t === 'id' ? c.v !== 'instanceof' : (c.t === 'str' || c.t === 'num' || c.t === 'chr' || c.v === '(' || c.v === '!')) return { k: 'cast', ty, a: this.lambda() || this.unary(), line };
        return null;
      });
    }
    args() { this.need('('); const r = [], s = this.commaOk; this.commaOk = false; if (!this.is(')')) do r.push(this.assign()); while (this.eat(',')); this.commaOk = s; this.need(')'); return r; }
    init() { const line = this.c.line; this.need('{'); const els = []; while (!this.is('}')) { if (this.is('.') && this.pk().t === 'id') { this.p++; const f = this.ident(); this.need('='); els.push({ f, v: this.is('{') ? this.init() : this.assign() }); } else els.push(this.is('{') ? this.init() : this.assign()); if (!this.eat(',')) break; } this.need('}'); return { k: 'init', els, line }; }
    primary() {
      const t = this.c, line = t.line;
      if (t.t === 'num') { this.p++; return { k: 'num', v: t.v, dbl: t.dbl, long: t.long, line }; }
      if (t.t === 'str') { this.p++; let v = t.v; if (this.lang === 'c') while (this.c.t === 'str') v += this.k[this.p++].v; return { k: 'str', v, line }; }
      if (t.t === 'chr') { this.p++; return { k: 'chr', v: t.v, line }; }
      if (this.is('(')) { this.p++; const s = this.commaOk; this.commaOk = true; const e = this.expr(); this.commaOk = s; this.need(')'); return e; }
      if (t.t === 'id') {
        if (this.lang === 'java') {
          if (t.v === 'true' || t.v === 'false') { this.p++; return { k: 'bool', v: t.v === 'true', line }; }
          if (t.v === 'null') { this.p++; return { k: 'null', line }; }
          if (t.v === 'this') { this.p++; if (this.is('(')) return { k: 'ctor', which: 'this', args: this.args(), line }; return { k: 'this', line }; }
          if (t.v === 'super') { this.p++; if (this.is('(')) return { k: 'ctor', which: 'super', args: this.args(), line }; this.need('.'); const m = this.ident(); return { k: 'scall', m, args: this.args(), line }; }
          if (t.v === 'new') return this.newExpr();
          if (PRIM.has(t.v) && t.v !== 'var') this.fail(`unexpected type '${t.v}' here`);
        }
        if (['if', 'else', 'while', 'for', 'return', 'try', 'catch', 'switch', 'case', 'class', 'do'].includes(t.v)) this.fail(`unexpected keyword '${t.v}'`);
        this.p++; return { k: 'name', v: t.v, line };
      }
      this.fail(t.t === 'eof' ? 'reached end of file while parsing' : `unexpected '${t.v}'`);
    }
    newExpr() {
      const line = this.c.line; this.p++;
      let name = this.ident(); while (this.eat('.')) name = this.ident();
      if (this.is('<')) { this.p++; if (!this.is('>')) do this.jtype(); while (this.eat(',')); this.need('>'); }
      if (this.is('[')) {
        const dims = []; let extra = 0;
        while (this.is('[')) { this.p++; if (this.eat(']')) { extra++; continue; } dims.push(this.expr()); this.need(']'); }
        if (this.is('{')) return { k: 'newarr', name, dims: [], init: this.init(), total: extra, line };
        return { k: 'newarr', name, dims, total: dims.length + extra, line };
      }
      const args = this.args(); let body = null;
      if (this.is('{')) { body = this.classBody(name + '$1'); }
      return { k: 'new', name, args, body, line };
    }
    postfix(a) {
      for (;;) {
        const line = this.c.line;
        if (this.c.t !== 'op') break;
        if (this.is('(') && this.lang === 'c' && a.k === 'name') { a = { k: 'call', f: a.v, args: this.args(), line }; continue; }
        if (this.is('(') && this.lang === 'java' && a.k === 'name') { a = { k: 'call', f: a.v, args: this.args(), line }; continue; }
        if (this.is('[')) { this.p++; const i = this.expr(); this.need(']'); a = { k: 'index', a, i, line }; continue; }
        if (this.is('.')) {
          this.p++; if (this.is('class')) { this.p++; a = { k: 'classlit', a, line }; continue; }
          if (this.is('this')) { this.p++; a = { k: 'this', line }; continue; }
          const m = this.ident();
          if (this.is('(') && this.lang === 'java') a = { k: 'mcall', o: a, m, args: this.args(), line }; else a = { k: 'field', o: a, m, line }; continue;
        }
        if (this.is('->') && this.lang === 'c') { this.p++; a = { k: 'arrow', o: a, m: this.ident(), line }; continue; }
        if (this.is('::') && this.lang === 'java') { this.p++; a = { k: 'mref', o: a, m: this.ident(), line }; continue; }
        if (this.is('++') || this.is('--')) { a = { k: 'post', op: this.k[this.p++].v, a, line }; continue; }
        break;
      }
      return a;
    }

    /* ----- statements ----- */
    block() { const line = this.c.line; this.need('{'); const b = []; while (!this.is('}')) { if (this.c.t === 'eof') this.fail("reached end of file while parsing: a '{' is never closed", line); b.push(this.stmt()); } this.p++; return { k: 'block', b, line, end: this.k[this.p - 1].line }; }
    cond() { this.need('('); const s = this.commaOk; this.commaOk = true; const e = this.expr(); this.commaOk = s; this.need(')'); return e; }
    stmt() {
      const t = this.c, line = t.line;
      if (this.is('{')) return this.block();
      if (this.eat(';')) return { k: 'empty', line };
      if (t.t === 'id') switch (t.v) {
        case 'if': { this.p++; const c = this.cond(), a = this.stmt(); let b = null; if (this.eat('else')) b = this.stmt(); return { k: 'if', c, a, b, line }; }
        case 'while': { this.p++; const c = this.cond(); return { k: 'while', c, b: this.stmt(), line }; }
        case 'do': { this.p++; const b = this.stmt(); this.need('while'); const c = this.cond(); this.need(';'); return { k: 'do', c, b, line }; }
        case 'for': {
          this.p++; this.need('(');
          if (this.lang === 'java') { const fe = this.attempt(() => { this.eat('final'); const ty = this.jtype(), id = this.ident(); if (!this.eat(':')) return null; return { ty, id }; }); if (fe) { const e = this.expr(); this.need(')'); return { k: 'foreach', ty: fe.ty, id: fe.id, e, b: this.stmt(), line }; } }
          let i = null, c = null, u = []; if (!this.eat(';')) { i = this.decl() || { k: 'expr', e: this.exprList(), line }; this.need(';'); }
          if (!this.is(';')) c = this.expr(); this.need(';'); if (!this.is(')')) do u.push(this.assign()); while (this.eat(',')); this.need(')');
          return { k: 'for', i, c, u, b: this.stmt(), line };
        }
        case 'return': { this.p++; let e = null; if (!this.is(';')) e = this.expr(); this.need(';'); return { k: 'return', e, line }; }
        case 'break': this.p++; this.need(';'); return { k: 'break', line };
        case 'continue': this.p++; this.need(';'); return { k: 'continue', line };
        case 'switch': return this.switchStmt(line);
        case 'else': this.fail("'else' without 'if'"); case 'case': this.fail("'case' outside switch");
      }
      if (this.lang === 'java' && t.t === 'id') {
        if (t.v === 'throw') { this.p++; const e = this.expr(); this.need(';'); return { k: 'throw', e, line }; }
        if (t.v === 'synchronized') { this.p++; const e = this.cond(); return { k: 'sync', e, b: this.block(), line }; }
        if (t.v === 'try') return this.tryStmt(line);
        if (t.v === 'catch' || t.v === 'finally') this.fail(`'${t.v}' without 'try'`);
        if (t.v === 'class') { const c = this.classDecl(); return { k: 'localclass', c, line }; }
      }
      const d = this.decl(); if (d) { this.need(';'); return d; }
      const s = this.commaOk; this.commaOk = true; const e = this.expr(); this.commaOk = s;
      if (!['assign', 'pre', 'post', 'call', 'mcall', 'new', 'ctor', 'scall', 'comma'].includes(e.k) && !(this.lang === 'c')) this.fail('not a statement', line);
      this.need(';'); return { k: 'expr', e, line };
    }
    exprList() { let e = this.assign(); while (this.eat(',')) e = { k: 'comma', a: e, b: this.assign(), line: e.line }; return e; }
    switchStmt(line) {
      this.p++; const e = this.cond(); this.need('{'); const cases = [];
      while (!this.is('}')) {
        const cl = this.c.line, vals = []; let def = false;
        if (this.eat('default')) def = true; else { this.need('case'); do vals.push(this.tern()); while (this.eat(',')); }
        if (this.eat('->')) { let body; if (this.is('{')) body = [this.block()]; else body = [this.stmt()]; body.push({ k: 'break', line: cl }); cases.push({ vals, def, body }); continue; }
        this.need(':'); const body = []; while (!this.is('case') && !this.is('default') && !this.is('}')) { if (this.c.t === 'eof') this.fail('reached end of file in switch', line); body.push(this.stmt()); } cases.push({ vals, def, body });
      }
      this.p++; return { k: 'switch', e, cases, line };
    }
    tryStmt(line) {
      this.p++; const res = [];
      if (this.eat('(')) { while (!this.is(')')) { this.eat('final'); const ty = this.jtype(), id = this.ident(); this.need('='); res.push({ ty, id, e: this.expr(), line: this.c.line }); if (!this.eat(';')) break; } this.need(')'); }
      const b = this.block(), cs = []; let f = null;
      while (this.eat('catch')) { this.need('('); this.eat('final'); const tys = [this.jtype().name]; while (this.eat('|')) tys.push(this.jtype().name); const id = this.ident(); this.need(')'); cs.push({ tys, id, b: this.block() }); }
      if (this.eat('finally')) f = this.block();
      if (!cs.length && !f && !res.length) this.fail("'try' without 'catch', 'finally' or resource declarations", line);
      return { k: 'try', res, b, cs, f, line };
    }
    decl() {
      const line = this.c.line;
      if (this.lang === 'c') {
        if (!this.isCTypeStart()) return null;
        const base = this.ctype(); const ds = [];
        if (this.is(';')) return { k: 'empty', line };
        do ds.push(this.cdeclr(base)); while (this.eat(','));
        return { k: 'decl', stat: base.stat, ds, line };
      }
      const r = this.attempt(() => { this.eat('final'); const ty = this.jtype(); if (this.c.t !== 'id' || this.is('instanceof')) return null; const nx = this.pk(); if (!(nx.t === 'op' && ['=', ';', ',', '[', ':'].includes(nx.v))) { if (nx.t === 'op' && nx.v === '(') return null; if (nx.line > this.c.line || nx.t !== 'op') return { ty }; return null; } return { ty }; });
      if (!r) return null;
      const ds = [];
      do { const t = { ...r.ty }; const id = this.ident(); while (this.is('[') && this.isAt(1, ']')) { this.p += 2; t.dim++; } let init = null; if (this.eat('=')) init = this.is('{') ? this.init() : this.assign(); ds.push({ id, type: t, init, line }); } while (this.eat(','));
      return { k: 'decl', ds, line };
    }
    cdeclr(base) {
      const line = this.c.line; const t = { ...base, ptr: 0 }; while (this.eat('*')) { t.ptr++; this.eat('const'); }
      const id = this.ident(), dims = []; while (this.eat('[')) { dims.push(this.is(']') ? null : this.expr()); this.need(']'); }
      let init = null; if (this.eat('=')) init = this.is('{') ? this.init() : this.assign();
      return { id, type: t, dims, init, line };
    }

    /* ----- Java top level ----- */
    mods() { const m = new Set(); for (;;) { if (this.is('@')) { this.p++; const a = this.ident(); m.add('@' + a); if (this.is('(')) { let d = 0; do { if (this.is('(')) d++; if (this.is(')')) d--; this.p++; } while (d); } continue; } if (this.c.t === 'id' && MODS.has(this.c.v) && !(this.is('synchronized') && this.isAt(1, '(')) && !(this.is('default') && this.isAt(1, ':'))) { m.add(this.ident()); continue; } return m; } }
    javaUnit() {
      const u = { imports: [], classes: [], pkg: null, file: this.file };
      if (this.eat('package')) { u.pkg = this.jtype().name; this.need(';'); }
      while (this.is('import')) { this.p++; this.eat('static'); let s = this.ident(); while (this.eat('.')) s += '.' + (this.eat('*') ? '*' : this.ident()); this.need(';'); u.imports.push(s); }
      while (this.c.t !== 'eof') { if (this.eat(';')) continue; const m = this.mods(); if (this.is('import')) this.fail("'import' must come before the class"); const c = this.classDecl(m); u.classes.push(c); }
      return u;
    }
    classDecl(mods = this.mods()) {
      const line = this.c.line; let kind = this.c.v;
      if (!['class', 'interface', 'enum'].includes(kind)) this.fail(`class, interface or enum expected but found '${this.c.v}'` + (this.is('}') ? " (one '}' too many?)" : ''));
      this.p++; const name = this.ident(); if (this.is('<')) { this.p++; while (!this.eat('>')) this.p++; }
      let ext = null, impl = [];
      if (this.eat('extends')) { if (kind === 'interface') do impl.push(this.jtype().name); while (this.eat(',')); else ext = this.jtype().name; }
      if (this.eat('implements')) do impl.push(this.jtype().name); while (this.eat(','));
      const c = kind === 'enum' ? this.enumBody(name) : this.classBody(name);
      return Object.assign(c, { kind, name, ext, impl, mods, line, file: this.file });
    }
    enumBody(name) { this.need('{'); const vals = []; while (this.c.t === 'id') { vals.push(this.ident()); if (!this.eat(',')) break; } this.eat(';'); this.need('}'); return { fields: [], methods: [], ctors: [], inits: [], classes: [], enumVals: vals }; }
    classBody(name) {
      const open = this.c.line; this.need('{'); const c = { fields: [], methods: [], ctors: [], inits: [], classes: [], name };
      while (!this.is('}')) {
        if (this.c.t === 'eof') this.fail("reached end of file while parsing: a '{' is never closed", open);
        if (this.eat(';')) continue;
        const m = this.mods(), line = this.c.line;
        if (this.is('{')) { c.inits.push({ stat: m.has('static'), b: this.block() }); continue; }
        if (['class', 'interface', 'enum'].includes(this.c.v) && this.c.t === 'id') { const n = this.classDecl(m); n.outer = name; c.classes.push(n); continue; }
        if (this.c.t === 'id' && this.isAt(1, '(')) {
          const id = this.ident(); const ps = this.params(), th = this.throws_();
          if (id !== name.replace('$1', '')) this.fail(`invalid method declaration; return type required for '${id}'`, line);
          c.ctors.push({ ps, b: this.block(), line, throws: th }); continue;
        }
        if (['if', 'while', 'for', 'return', 'try', 'switch'].includes(this.c.v) && this.c.t === 'id') this.fail(`'${this.c.v}' must be inside a method`);
        const ty = this.jtype(); const id = this.ident();
        if (this.is('(')) { const ps = this.params(), th = this.throws_(); let b = null; if (!this.eat(';')) b = this.block(); c.methods.push({ id, ps, ret: ty, b, stat: m.has('static'), mods: m, line, throws: th }); continue; }
        this.p--; do { const t = { ...ty }; const l = this.c.line, f = this.ident(); while (this.is('[') && this.isAt(1, ']')) { this.p += 2; t.dim++; } let init = null; if (this.eat('=')) init = this.is('{') ? this.init() : this.assign(); c.fields.push({ id: f, type: t, init, stat: m.has('static'), mods: m, line: l }); } while (this.eat(',')); this.need(';');
      }
      this.p++; return c;
    }
    params() { this.need('('); const ps = []; if (!this.is(')')) do { this.eat('final'); const ty = this.jtype(); const id = this.ident(); while (this.is('[') && this.isAt(1, ']')) { this.p += 2; ty.dim++; } ps.push({ id, type: ty }); } while (this.eat(',')); this.need(')'); return ps; }
    throws_() { const t = []; if (this.eat('throws')) do t.push(this.jtype().name); while (this.eat(',')); return t; }

    /* ----- C top level ----- */
    cUnit() {
      const u = { funcs: Object.create(null), globals: [], structs: (this.structs ||= Object.create(null)), protos: {}, defs: this.defs, includes: this.includes, file: this.file };
      while (this.c.t !== 'eof') {
        if (this.eat(';')) continue; const line = this.c.line;
        if (this.eat('typedef')) {
          if (this.is('struct')) { const ty = this.ctype(); let ptr = 0; while (this.eat('*')) ptr++; const nm = this.ident(); if (this.structs[ty.name]) this.structs[nm] = this.structs[ty.name]; this.types.add(nm); this.need(';'); continue; }
          this.ctype(); while (this.eat('*')); this.types.add(this.ident()); this.need(';'); continue;
        }
        const base = this.ctype(); if (this.eat(';')) continue;
        let ptr = 0; while (this.eat('*')) ptr++;
        const save = this.p, id = this.ident();
        if (this.is('(')) {
          this.p++; const ps = [];
          if (!this.is(')')) { if (this.is('void') && this.isAt(1, ')')) this.p++; else do { if (this.eat('...')) break; const b = this.ctype(); while (this.eat('*')) { b.ptr++; this.eat('const'); } const pid = this.c.t === 'id' ? this.ident() : '_'; while (this.eat('[')) { if (!this.is(']')) this.expr(); this.need(']'); b.ptr++; } ps.push({ id: pid, type: b }); } while (this.eat(',')); }
          this.need(')');
          if (this.eat(';')) { u.protos[id] = { ps, line }; continue; }
          if (u.funcs[id]) this.fail(`redefinition of '${id}'`, line);
          u.funcs[id] = { id, ps, ret: { ...base, ptr }, b: this.block(), line }; continue;
        }
        this.p = save - ptr; const ds = []; do ds.push(this.cdeclr(base)); while (this.eat(',')); this.need(';'); u.globals.push({ k: 'decl', ds, line });
      }
      return u;
    }
  }
  return { CompileError, tokenize, Parser, parseJava: (s, f) => new Parser(s, 'java', f).javaUnit(), parseC: (s, f, t) => new Parser(s, 'c', f, t).cUnit(), PRIM };
})();
 if (typeof module !== 'undefined') module.exports = Lang;
