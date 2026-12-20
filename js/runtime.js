/* Runs the AST from lang.js. Every thread is a generator; blocking calls yield a wait condition,
   so several programs (server, clients) run side by side on one simulated network. */
const Runtime = (() => {
  const CE = (typeof Lang !== 'undefined' ? Lang : require('./lang.js')).CompileError;
  const L = typeof Lang !== 'undefined' ? Lang : require('./lang.js');

  /* ---------- values ---------- */
  class D { constructor(v) { this.v = v; } }            // double / float
  class Ch { constructor(c) { this.c = c; } }            // Java char
  class JArr { constructor(t, a) { this.et = t; this.a = a; } }
  class Ptr { constructor(o, i, t) { this.o = o; this.i = i; this.t = t; } get() { return this.o[this.i]; } set(v) { this.o[this.i] = v; } }
  class Struct { constructor(n, f) { this.n = n; this.f = f; } }
  class JThrow { constructor(ex) { this.ex = ex; } }
  class Ret { constructor(v) { this.v = v; } }
  const BRK = { brk: 1 }, CNT = { cnt: 1 };
  class Exit { constructor(c) { this.code = c; } }
  class Fatal extends Error { constructor(m, line, file) { super(m); this.line = line; this.file = file; } }
  const int32 = x => x | 0;
  const num = v => v instanceof D ? v.v : v instanceof Ch ? v.c.charCodeAt(0) : v === true ? 1 : v === false ? 0 : v;
  const dstr = v => { if (Number.isNaN(v)) return 'NaN'; if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity'; if (Object.is(v, -0)) return '-0.0'; const a = Math.abs(v); if (Number.isInteger(v) && a < 1e7) return v + '.0'; if (a >= 1e7 || (a < 1e-3 && a > 0)) { let [m, e] = v.toExponential().split('e'); if (!m.includes('.')) m += '.0'; return m + 'E' + (+e); } return String(v); };

  /* ---------- network ---------- */
  class Net {
    constructor() { this.tcp = new Map(); this.udp = new Map(); this.portmap = new Map(); this.rmi = new Map(); this.reg = new Set(); this.ior = new Map(); this.files = new Map(); this.eph = 49152; this.log = []; this.now = 0; this.on = null; }
    ev(kind, from, to, text) { const e = { t: this.log.length, kind, from, to, text }; if (this.log.length < 4000) this.log.push(e); this.on?.(e); }
  }
  class End { constructor() { this.buf = ''; this.eof = false; this.closed = false; this.peer = null; this.port = 0; } }
  const HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', 'tests.u-alger.dz', '192.168.1.10', '']);
  const hostOk = h => HOSTS.has(h) || /^192\.168\.\d+\.\d+$/.test(h) || /^10\.\d+\.\d+\.\d+$/.test(h);

  /* ---------- scheduler ---------- */
  class World {
    constructor(opt = {}) { this.net = new Net(); this.procs = []; this.steps = 0; this.max = opt.max || 3e6; this.clock = 0; this.idle = false; }
    proc(name, opts) { const p = new Proc(this, name, opts); this.procs.push(p); return p; }
    kill(p) { p.finish(137); }
    /* run until nothing can move; returns why it stopped */
    run(budget = 4e5) {
      let used = 0;
      for (;;) {
        let moved = false;
        for (const p of this.procs) for (const th of [...p.threads]) {
          if (th.done) continue;
          if (th.wait) { if (th.until != null && this.clock >= th.until) { th.timedOut = true; th.wait = null; th.until = null; } else if (th.wait()) { th.wait = null; th.until = null; } else continue; }
          moved = true; let n = 60;
          while (n-- > 0 && !th.done) {
            used++; this.steps++;
            let r; p.cur = th;
            try { r = th.g.next(th.timedOut); th.timedOut = false; } catch (e) { p.crash(th, e); break; }
            if (r.done) { th.done = true; p.threadDone(th); break; }
            if (r.value && r.value.wait) { if (!r.value.wait()) { th.wait = r.value.wait; th.until = r.value.ms != null ? this.clock + r.value.ms : null; th.why = r.value.why; break; } }
          }
        }
        if (!moved) {
          const ts = []; for (const p of this.procs) for (const th of p.threads) if (!th.done && th.until != null) ts.push(th.until);
          if (ts.length) { this.clock = Math.max(this.clock, Math.min(...ts)); continue; }
          return 'idle';
        }
        if (used > budget) return 'busy';
        if (this.steps > this.max) return 'limit';
      }
    }
  }
  class Proc {
    constructor(world, name, opts = {}) { this.w = world; this.net = world.net; this.name = name; this.threads = []; this.out = ''; this.err = ''; this.stdin = opts.stdin || ''; this.stdinEof = !!opts.eof; this.interactive = !!opts.interactive; this.exit = null; this.fds = [null, null, null]; this.owned = new Set(); this.onout = opts.onout; this.tid = 0; this.maxThreads = 0; this.calls = {}; this.usedThreads = 0; }
    spawn(g, name, daemon) { const th = { g, name: name || 'Thread-' + this.tid, id: this.tid++, done: false, wait: null, until: null, daemon }; this.threads.push(th); this.usedThreads++; this.maxThreads = Math.max(this.maxThreads, this.threads.filter(t => !t.done).length); return th; }
    print(s, err) { if (this.out.length > 60000) return; this.out += s; if (err) this.err += s; this.onout?.(s, err); }
    note(k) { this.calls[k] = (this.calls[k] || 0) + 1; }
    crash(th, e) {
      th.done = true;
      if (e instanceof Exit) return this.finish(e.code);
      if (e instanceof JThrow) { this.print(`Exception in thread "${th.name}" ${exStr(e.ex)}\n` + (e.ex.line ? `\tat line ${e.ex.line}\n` : ''), true); this.crashed = exStr(e.ex); if (this.exit == null) this.threadDone(th, 1); return; }
      if (e instanceof Fatal) { this.print(`${e.file ? e.file + ':' : ''}${e.line ? 'line ' + e.line + ': ' : ''}${e.message}\n`, true); this.crashed = e.message; return this.finish(139); }
      if (e instanceof RangeError) { this.print('StackOverflowError: a method keeps calling itself\n', true); this.crashed = 'StackOverflowError'; return this.finish(1); }
      this.print('Simulator error: ' + e.message + '\n', true); this.crashed = e.message; this.internal = e; this.finish(1);
    }
    threadDone(th, code) { if (this.exit != null) return; if (this.cmode ? th.id === 0 : !this.threads.some(t => !t.done && !t.daemon) && !this.exported) this.finish(code ?? (this.crashed ? 1 : 0)); }
    finish(code) {
      if (this.exit != null) return; this.exit = code; for (const t of this.threads) t.done = true;
      for (const r of this.owned) r.release();
    }
    get waitingInput() { return this.exit == null && this.threads.some(t => !t.done && t.why === 'stdin'); }
    get waits() { return this.threads.filter(t => !t.done && t.why).map(t => t.why); }
  }
  const exStr = x => { const c = x.cls?.name || x.name; const full = FULL[c] || c; return x.msg == null ? full : full + ': ' + x.msg; };
  const FULL = Object.create(null), EXC = Object.create(null);
  const exdef = (s, pkg, par) => s.split(' ').forEach(n => { EXC[n] = par; FULL[n] = pkg + '.' + n; });
  exdef('Throwable', 'java.lang', null); exdef('Exception Error', 'java.lang', 'Throwable');
  exdef('RuntimeException InterruptedException CloneNotSupportedException ClassNotFoundException', 'java.lang', 'Exception'); exdef('IOException', 'java.io', 'Exception');
  exdef('NotBoundException AlreadyBoundException', 'java.rmi', 'Exception');
  exdef('RemoteException', 'java.rmi', 'IOException'); exdef('ConnectIOException ServerException', 'java.rmi', 'RemoteException');
  exdef('SocketException UnknownHostException MalformedURLException', 'java.net', 'IOException'); exdef('EOFException FileNotFoundException InterruptedIOException', 'java.io', 'IOException'); exdef('SocketTimeoutException', 'java.net', 'InterruptedIOException'); exdef('ConnectException BindException', 'java.net', 'SocketException');
  exdef('ArithmeticException NullPointerException ClassCastException IllegalArgumentException IllegalStateException IndexOutOfBoundsException UnsupportedOperationException NegativeArraySizeException', 'java.lang', 'RuntimeException');
  exdef('NumberFormatException', 'java.lang', 'IllegalArgumentException'); exdef('ArrayIndexOutOfBoundsException StringIndexOutOfBoundsException', 'java.lang', 'IndexOutOfBoundsException'); exdef('NoSuchElementException ConcurrentModificationException', 'java.util', 'RuntimeException'); exdef('InputMismatchException', 'java.util', 'NoSuchElementException');
  exdef('UserException', 'org.omg.CORBA', 'Exception'); exdef('SystemException', 'org.omg.CORBA', 'RuntimeException'); exdef('COMM_FAILURE OBJECT_NOT_EXIST TRANSIENT INV_OBJREF', 'org.omg.CORBA', 'SystemException');
  const isa = (n, p) => { while (n) { if (n === p) return true; n = EXC[n]; } return false; };

  const netConnect = (p, host, port) => {
    if (!hostOk(host)) return { e: 'host' };
    const l = p.net.tcp.get(port); if (!l || l.closed) { p.net.ev('refused', p.name, ':' + port, 'connect()'); return { e: 'refused' }; }
    if (l.q.length >= l.backlog) return { e: 'refused' };
    const a = new End(), b = new End(); a.peer = b; b.peer = a; a.port = p.net.eph++; a.rport = port; b.port = port; b.rport = a.port; a.owner = p; b.owner = l.owner; l.q.push(b);
    const rel = e => ({ release() { netClose(e); } }); a.h = rel(a); p.owned.add(a.h); b.h = rel(b); l.owner.owned.add(b.h);
    p.net.ev('connect', p.name, l.owner.name, 'SYN → port ' + port); return { end: a };
  };
  const netClose = e => { if (e.closed) return; e.closed = true; if (e.peer) e.peer.eof = true; e.owner?.net.ev('close', e.owner.name, e.peer?.owner?.name, 'close()'); };
  const netSend = (e, s) => { if (e.closed) return -1; if (e.peer.closed) return -1; e.peer.buf += s; e.owner.net.ev('data', e.owner.name, e.peer.owner?.name, s); return s.length; };
  const netListen = (p, port, backlog) => { if (p.net.tcp.has(port)) return null; const l = { port, q: [], backlog: backlog || 50, closed: false, owner: p }; l.release = () => { l.closed = true; p.net.tcp.delete(port); l.q.forEach(netClose); }; p.net.tcp.set(port, l); p.owned.add(l); p.net.ev('listen', p.name, '', 'listening on port ' + port); return l; };
  const udpOpen = (p, port) => { if (port && p.net.udp.has(port)) return null; const u = { port: port || p.net.eph++, q: [], closed: false, owner: p }; u.release = () => { u.closed = true; p.net.udp.delete(u.port); }; p.net.udp.set(u.port, u); p.owned.add(u); return u; };
  const udpSend = (p, u, host, port, s) => { const d = hostOk(host) ? p.net.udp.get(port) : null; p.net.ev(d ? 'data' : 'lost', p.name, d?.owner.name || ':' + port, s); if (d) d.q.push({ data: s, host: '127.0.0.1', port: u.port }); };

  /* ---------- format ---------- */
  function format(f, args, java) {
    let i = 0;
    return f.replace(/%([-+0 #,]*)(\d+)?(?:\.(\d+))?(?:hh|h|ll|l|z|j|t)?([a-zA-Z%])/g, (m, fl, w, pr, c) => {
      if (c === '%') return '%'; if (c === 'n' && java) return '\n'; let a = args[i++], s;
      switch (c) {
        case 'd': case 'i': case 'u': if (java && a instanceof D) throw { ife: "d != java.lang.Double" }; s = String(Math.trunc(Number(num(a)))); if (c === 'u' && s[0] === '-') s = String(4294967296 + Number(s)); break;
        case 'f': case 'F': s = Number(num(a)).toFixed(pr ?? 6); break; case 'g': { const v = Number(num(a)); s = String(parseFloat(v.toPrecision(pr ? +pr : 6))); break; } case 'e': s = Number(num(a)).toExponential(pr ?? 6).replace(/e([+-])(\d)$/, 'e$10$2'); break;
        case 'x': s = (Number(num(a)) >>> 0).toString(16); break; case 'X': s = (Number(num(a)) >>> 0).toString(16).toUpperCase(); break; case 'o': s = (Number(num(a)) >>> 0).toString(8); break;
        case 'c': s = a instanceof Ch ? a.c : String.fromCharCode(num(a)); break; case 'p': s = '0x7ffd' + (a ? '1a2c' : '0000'); break; case 'b': s = String(a); break;
        case 's': s = java ? a : cstr(a); if (pr != null) s = s.slice(0, +pr); break; default: s = m;
      }
      if (fl.includes('+') && 'dif'.includes(c) && s[0] !== '-') s = '+' + s;
      if (w) s = fl.includes('-') ? s.padEnd(+w) : fl.includes('0') && 'dfxX'.includes(c) ? (s[0] === '-' ? '-' + s.slice(1).padStart(+w - 1, '0') : s.padStart(+w, '0')) : s.padStart(+w); return s;
    });
  }
  const cstr = p => { if (p == null || p === 0) return '(null)'; if (!(p instanceof Ptr)) throw new Fatal('Segmentation fault (this value is not a string pointer)'); let s = '', i = p.i; if (!Array.isArray(p.o)) throw new Fatal('Segmentation fault'); while (p.o[i]) { s += String.fromCharCode(p.o[i]); if (++i > 1e5) break; } return s; };
  const mkstr = s => { const a = [...s].map(c => c.charCodeAt(0)); a.push(0); return new Ptr(a, 0, 'char'); };
  const utf = s => s;

  /* ==================== JAVA ==================== */
  const T = n => ({ name: n, dim: 0 });
  class Cls { constructor(n, sup) { this.name = n; this.sup = sup; this.m = {}; this.sf = {}; } }
  class Obj { constructor(c) { this.cls = c; this.f = {}; } }
  class JavaVM {
    constructor(files, opt = {}) { // files: [{name, src}]
      this.cls = new Map(); this.units = []; this.opt = opt;
      for (const f of files) this.units.push(L.parseJava(f.src, f.name));
      for (const u of this.units) { this.addAll(u.classes, u); }
      for (const c of this.cls.values()) this.link(c);
      for (const u of this.units) new JavaCheck(this, u).run();
    }
    addAll(list, u) { for (const c of list) { if (this.cls.has(c.name)) throw new CE(`duplicate class: ${c.name}`, c.line, c.file); c.unit = u; this.cls.set(c.name, c); this.addAll(c.classes, u); } }
    link(c) {
      c.mt = Object.create(null); for (const m of c.methods) { (c.mt[m.id] ||= []).push(m); m.cls = c; }
      if (EXC[c.ext] !== undefined) { EXC[c.name] = c.ext; FULL[c.name] = c.name; }
    }
    chain(c) { const r = []; while (c) { r.push(c); c = this.cls.get(c.ext); } return r; }
    builtinBase(c) { while (c) { const s = this.cls.get(c.ext); if (!s) return c.ext; c = s; } return null; }
    find(c, name, n) { for (const k of this.chain(c)) { const ms = k.mt[name]; if (ms) { const m = ms.find(x => x.ps.length === n && x.b) || ms.find(x => x.ps.length && x.ps[x.ps.length - 1].type.dim && n >= x.ps.length - 1 && x.b); if (m) return m; } for (const i of k.impl) { const it = this.cls.get(i); const d = it?.mt[name]?.find(x => x.ps.length === n && x.b); if (d) return d; } } return null; }
    findBest(c, name, args) { for (const k of this.chain(c)) { const ms = (k.mt[name] || []).filter(x => x.ps.length === args.length && x.b); if (ms.length > 1) { const b = ms.find(x => x.ps.every((p, i) => fits(p.type, args[i]))); if (b) return b; } if (ms.length) return ms[0]; } return this.find(c, name, args.length); }
    subtype(n, p) { if (n === p || p === 'Object') return true; if (isa(n, p)) return true; const c = this.cls.get(n); if (!c) return (SUPER[n] || []).some(s => this.subtype(s, p)); if (c.impl.some(i => this.subtype(i, p))) return true; return c.ext ? this.subtype(c.ext, p) : (p === 'Remote' && c.impl.includes('Remote')); }
    start(proc, main, args = []) {
      const c = this.cls.get(main); if (!c) throw new CE(`could not find or load main class ${main}`, 1, main + '.java');
      const m = c.mt.main?.find(x => x.stat && x.ps.length === 1); if (!m) throw new CE(`no "public static void main(String[] args)" found in ${main}`, c.line, c.file);
      const vm = new JavaExec(this, proc); proc.vm = vm; proc.spawn(vm.boot(c, m, args), 'main'); return vm;
    }
  }
  const SUPER = { __proto__: null, ArrayList: ['List'], LinkedList: ['List', 'Queue'], CopyOnWriteArrayList: ['List'], List: ['Collection'], HashMap: ['Map'], ConcurrentHashMap: ['Map'], TreeMap: ['Map'], LinkedHashMap: ['Map'], HashSet: ['Set'], Integer: ['Number'], Double: ['Number'] };
  const INTS = new Set(['int', 'long', 'short', 'byte', 'Integer', 'Long', 'Short', 'Byte']), DBL = new Set(['double', 'float', 'Double', 'Float']);
  const fits = (t, v) => { if (t.dim) return v == null || v instanceof JArr; if (INTS.has(t.name)) return typeof v === 'number'; if (DBL.has(t.name)) return v instanceof D || typeof v === 'number'; if (t.name === 'String') return v == null || typeof v === 'string'; if (t.name === 'boolean') return typeof v === 'boolean'; if (t.name === 'char') return v instanceof Ch; return typeof v !== 'number' && typeof v !== 'boolean' || t.name === 'Object'; };

  /* static checks that javac would report */
  const KNOWN = new Set('String System Integer Double Math Thread Runnable Object Boolean Long Character StringBuilder StringBuffer Naming LocateRegistry Registry UnicastRemoteObject InetAddress Executors Arrays Collections List ArrayList Map HashMap Scanner BufferedReader InputStreamReader PrintWriter Socket ServerSocket DatagramSocket DatagramPacket ORB POA POAHelper Files Paths StandardCharsets TimeUnit Objects Float Short Byte Exception Override CompletableFuture ConcurrentHashMap CopyOnWriteArrayList Charset LocalTime'.split(' '));
  const PKG = { __proto__: null, 'java.io': 'IOException BufferedReader InputStreamReader PrintWriter DataInputStream DataOutputStream OutputStreamWriter BufferedWriter InputStream OutputStream Serializable', 'java.net': 'Socket ServerSocket DatagramSocket DatagramPacket InetAddress InetSocketAddress SocketException UnknownHostException SocketTimeoutException ConnectException BindException', 'java.util': 'Scanner List ArrayList Map HashMap Set HashSet LinkedList Arrays Collections Iterator LinkedHashMap TreeMap Queue', 'java.rmi': 'Remote RemoteException Naming NotBoundException', 'java.rmi.server': 'UnicastRemoteObject', 'java.rmi.registry': 'LocateRegistry Registry', 'java.util.concurrent': 'ExecutorService Executors ConcurrentHashMap CopyOnWriteArrayList TimeUnit', 'java.nio.file': 'Files Paths Path', 'java.nio.charset': 'StandardCharsets', 'org.omg.CORBA': 'ORB', 'org.omg.PortableServer': 'POA POAHelper' };
  const WHERE = Object.create(null); for (const p in PKG) PKG[p].split(' ').forEach(n => WHERE[n] = p);
  const IOCALL = { __proto__: null, accept: 1, getInputStream: 1, getOutputStream: 1, readLine: 1, receive: 1, readUTF: 1, writeUTF: 1, readInt: 1, writeInt: 1, readDouble: 1, writeDouble: 1 }, IONEW = { __proto__: null, ServerSocket: 'IOException', Socket: 'IOException', DatagramSocket: 'SocketException' };
  class JavaCheck {
    constructor(vm, u) { this.vm = vm; this.u = u; }
    err(m, line) { throw new CE(m, line, this.u.file); }
    run() { for (const c of this.u.classes) this.klass(c, []); }
    tyOk(t, line) { const n = t.name; if (L.PRIM.has(n) || this.vm.cls.has(n) || /^[A-Z]$/.test(n)) return; if (EXC[n] !== undefined || WHERE[n]) { this.imp(n, line); return; } if (KNOWN.has(n) || this.vm.opt.known?.includes(n)) return; this.err(`cannot find symbol: class ${n}` + (n === 'string' ? ' (Java writes String with a capital S)' : ''), line); }
    imp(n, line) { const p = WHERE[n]; if (!p || this.vm.cls.has(n)) return; if (this.u.imports.some(i => i === p + '.' + n || i === p + '.*')) return; this.err(`cannot find symbol: class ${n}: add "import ${p}.${n};" (or ${p}.*)`, line); }
    klass(c, outer) {
      this.c = c; if (c.ext && !this.vm.cls.has(c.ext) && c.ext !== 'Object') { if (WHERE[c.ext]) this.imp(c.ext, c.line); else if (!KNOWN.has(c.ext) && EXC[c.ext] === undefined && !/POA$/.test(c.ext)) this.err(`cannot find symbol: class ${c.ext}`, c.line); }
      for (const i of c.impl) if (!this.vm.cls.has(i) && i !== 'Runnable') { if (WHERE[i]) this.imp(i, c.line); else if (!['Comparable', 'Cloneable', 'Callable', 'AutoCloseable'].includes(i)) this.err(`cannot find symbol: class ${i}`, c.line); }
      if (c.kind === 'class' && !c.mods?.has('abstract')) {
        const need = []; for (const i of c.impl) { const it = this.vm.cls.get(i); if (it) for (const m of it.methods) if (!m.b) need.push([i, m]); else; if (i === 'Runnable') need.push(['Runnable', { id: 'run', ps: [] }]); }
        for (const [i, m] of need) if (!this.vm.find(c, m.id, m.ps.length)) this.err(`${c.name} is not abstract and does not override abstract method ${m.id}(${m.ps.map(p => p.type.name).join(',')}) in ${i}`, c.line);
      }
      const fs = new Set(outer); for (const k of this.vm.chain(c)) k.fields.forEach(f => fs.add(f.id)); this.fields = fs;
      for (const f of c.fields) { this.tyOk(f.type, f.line); if (f.init) { this.m = { throws: ['Exception'] }; this.env = [new Set()]; this.tries = []; this.e(f.init); } }
      for (const m of [...c.methods, ...c.ctors]) {
        m.ps.forEach(p => this.tyOk(p.type, m.line)); if (m.ret) this.tyOk(m.ret, m.line); m.throws.forEach(t => this.tyOk(T(t), m.line)); if (!m.b) continue;
        this.c = c; this.fields = fs; this.m = m; this.env = [new Set(m.ps.map(p => p.id))]; this.tries = []; this.s(m.b);
        if (m.ret && m.ret.name !== 'void' && !this.ends(m.b)) this.err('missing return statement', m.b.end);
      }
      for (const n of c.classes) { new JavaCheck(this.vm, this.u).klass(n, fs); }
    }
    ends(s) { if (!s) return false; switch (s.k) { case 'return': case 'throw': return true; case 'block': return s.b.some(x => this.ends(x)); case 'if': return !!s.b && this.ends(s.a) && this.ends(s.b); case 'while': return s.c.k === 'bool' && s.c.v; case 'for': return !s.c; case 'try': return this.ends(s.f) || (this.ends(s.b) && s.cs.every(c => this.ends(c.b))); case 'switch': return s.cases.some(c => c.def) && s.cases.every((c, i) => c.body.length ? c.body.some(x => this.ends(x)) : i < s.cases.length - 1); case 'sync': return this.ends(s.b); case 'do': return s.c.k === 'bool' && s.c.v; } return false; }
    checked(ex, what, line) { if (this.tries.some(t => t.some(c => isa(ex, c)))) return; if (this.m.throws.some(t => isa(ex, t))) return; this.err(`unreported exception ${ex}; must be caught or declared to be thrown (${what})`, line); }
    has(v) { return this.env.some(s => s.has(v)) || this.fields.has(v); }
    def(v, line) { if (this.env.some(s => s.has(v))) this.err(`variable ${v} is already defined in this method`, line); this.env[this.env.length - 1].add(v); }
    s(s) {
      if (!s) return;
      switch (s.k) {
        case 'block': this.env.push(new Set()); { let dead = null; for (const x of s.b) { if (dead) this.err('unreachable statement', x.line); this.s(x); if (['return', 'break', 'continue', 'throw'].includes(x.k) || (x.k === 'while' && x.c.k === 'bool' && x.c.v && !this.brk(x.b))) dead = x; } } this.env.pop(); break;
        case 'decl': for (const d of s.ds) { this.tyOk(d.type, d.line); if (d.init) { this.e(d.init); this.assignTy(d.type, d.init, d.line); } this.def(d.id, d.line); } break;
        case 'expr': this.e(s.e); break;
        case 'if': this.e(s.c); this.scoped(s.a); this.scoped(s.b); break;
        case 'while': case 'do': this.e(s.c); this.scoped(s.b); break;
        case 'for': this.env.push(new Set()); this.s(s.i); if (s.c) this.e(s.c); s.u.forEach(u => this.e(u)); this.scoped(s.b); this.env.pop(); break;
        case 'foreach': this.env.push(new Set()); this.e(s.e); this.def(s.id, s.line); this.scoped(s.b); this.env.pop(); break;
        case 'return': if (s.e) { if (this.m.ret?.name === 'void') this.err('incompatible types: unexpected return value', s.line); this.e(s.e); } else if (this.m.ret && this.m.ret.name !== 'void' && !this.inLam) this.err('incompatible types: missing return value', s.line); break;
        case 'throw': this.e(s.e); if (s.e.k === 'new' && EXC[s.e.name] !== undefined && !isa(s.e.name, 'RuntimeException')) this.checked(s.e.name, 'throw', s.line); break;
        case 'switch': this.e(s.e); this.env.push(new Set()); s.cases.forEach(c => c.body.forEach(x => this.s(x))); this.env.pop(); break;
        case 'sync': this.e(s.e); this.s(s.b); break;
        case 'try': this.env.push(new Set()); this.tries.push(s.cs.flatMap(c => c.tys)); for (const r of s.res) { this.tyOk(r.ty, r.line); this.e(r.e); this.def(r.id, r.line); if (/Socket|Reader|Stream/.test(r.ty.name) && r.ty.name !== 'DatagramSocket') this.checked('IOException', `implicit close() on resource '${r.id}'`, r.line); } this.s(s.b); this.tries.pop(); this.env.pop();
          for (const c of s.cs) { c.tys.forEach(t => this.tyOk(T(t), s.line)); this.env.push(new Set()); this.def(c.id, s.line); this.s(c.b); this.env.pop(); } if (s.f) this.s(s.f); break;
      }
    }
    brk(s) { if (!s) return false; switch (s.k) { case 'break': return true; case 'block': return s.b.some(x => this.brk(x)); case 'if': return this.brk(s.a) || this.brk(s.b); case 'try': return this.brk(s.b) || s.cs.some(c => this.brk(c.b)) || this.brk(s.f); case 'switch': return false; case 'sync': return this.brk(s.b); } return false; }
    scoped(s) { if (!s) return; this.env.push(new Set()); this.s(s); this.env.pop(); }
    assignTy(t, e, line) { const isS = e.k === 'str', isN = e.k === 'num'; if (t.dim) return; if (t.name === 'String' && (isN || e.k === 'bool' || e.k === 'chr')) this.err(`incompatible types: ${isN ? (e.dbl ? 'double' : 'int') : e.k === 'bool' ? 'boolean' : 'char'} cannot be converted to String`, line); if ((INTS.has(t.name) || DBL.has(t.name)) && isS) this.err(`incompatible types: String cannot be converted to ${t.name}`, line); if (INTS.has(t.name) && isN && e.dbl) this.err(`incompatible types: possible lossy conversion from double to ${t.name}`, line); if (INTS.has(t.name) && e.k === 'mcall' && ['readLine', 'nextLine'].includes(e.m)) this.err(`incompatible types: String cannot be converted to ${t.name}`, line); }
    e(e) {
      if (!e || typeof e !== 'object') return;
      switch (e.k) {
        case 'name': if (!this.has(e.v)) this.err(`cannot find symbol: variable ${e.v}`, e.line); return;
        case 'field': case 'classlit': { const o = e.o || e.a; if (o.k === 'name' && !this.has(o.v)) { this.cls(o.v, e.line); return; } if (o.k === 'field') { if (this.pkg(o)) return; } this.e(o); return; }
        case 'mcall': {
          if (e.o.k === 'name' && !this.has(e.o.v)) this.cls(e.o.v, e.line); else if (e.o.k === 'field' && this.pkg(e.o)); else this.e(e.o);
          if (IOCALL[e.m] && !(e.o.k === 'name' && this.vm.cls.has(e.o.v))) this.checked('IOException', e.m + '()', e.line);
          if (e.o.k === 'name' && e.o.v === 'Thread' && e.m === 'sleep') this.checked('InterruptedException', 'Thread.sleep()', e.line);
          if (e.o.k === 'name' && (e.o.v === 'Naming' || e.o.v === 'LocateRegistry')) { this.checked('RemoteException', e.o.v + '.' + e.m + '()', e.line); if (e.m === 'lookup') this.checked('NotBoundException', 'Naming.lookup()', e.line); if (e.o.v === 'Naming') this.checked('MalformedURLException', 'Naming.' + e.m + '()', e.line); }
          e.args.forEach(a => this.e(a)); return;
        }
        case 'call': { let ok = false; for (const c of [...this.vm.chain(this.c), ...(this.c.outer ? [this.vm.cls.get(this.c.outer)] : [])]) if (c?.mt?.[e.f]) { ok = true; const ms = c.mt[e.f]; if (!ms.some(m => m.ps.length === e.args.length || m.ps.some(p => p.type.dim))) this.err(`method ${e.f} in class ${c.name} cannot be applied to given types: required ${ms[0].ps.length} argument(s), found ${e.args.length}`, e.line); const m = ms[0]; m.throws.forEach(t => { if (!isa(t, 'RuntimeException') && EXC[t] !== undefined) this.checked(t, e.f + '()', e.line); }); if (!m.stat && this.m.stat && !this.c.name.includes('$')) this.err(`non-static method ${e.f}() cannot be referenced from a static context`, e.line); break; } if (!ok && !this.vm.builtinBase(this.c) && !['getClass', 'hashCode', 'toString', 'equals', 'notify', 'notifyAll', 'wait'].includes(e.f)) this.err(`cannot find symbol: method ${e.f}()`, e.line); e.args.forEach(a => this.e(a)); return; }
        case 'new': {
          const c = this.vm.cls.get(e.name); if (!c) this.tyOk(T(e.name), e.line); else if (c.kind === 'interface' && !e.body) this.err(`${e.name} is abstract; cannot be instantiated`, e.line); else if (!e.body && c.kind === 'class') { const ns = c.ctors.length ? c.ctors.map(x => x.ps.length) : [0]; if (!ns.includes(e.args.length) && EXC[e.name] === undefined) this.err(`constructor ${e.name} cannot be applied to given types: required ${ns.join(' or ')} argument(s), found ${e.args.length}`, e.line); const k = c.ctors.find(x => x.ps.length === e.args.length); k?.throws.forEach(t => { if (EXC[t] !== undefined && !isa(t, 'RuntimeException')) this.checked(t, `new ${e.name}()`, e.line); }); }
          if (IONEW[e.name] && !c) this.checked(IONEW[e.name], `new ${e.name}()`, e.line);
          e.args.forEach(a => this.e(a)); if (e.body) { const b = e.body; b.mt = Object.create(null); b.methods.forEach(m => (b.mt[m.id] ||= []).push(m)); b.impl = []; const sv = [this.m, this.tries, this.c, this.inLam]; for (const m of b.methods) if (m.b) { this.m = m; this.tries = []; this.env.push(new Set(m.ps.map(p => p.id))); const s2 = this.fields; this.fields = new Set([...s2, ...b.fields.map(f => f.id)]); this.s(m.b); this.fields = s2; this.env.pop(); } [this.m, this.tries, this.c, this.inLam] = sv; } return;
        }
        case 'lambda': { const sv = [this.tries, this.m, this.inLam]; this.tries = []; this.m = { throws: [], ret: null, stat: this.m.stat }; this.inLam = true; this.env.push(new Set(e.params)); if (e.body) this.s(e.body); else this.e(e.expr); this.env.pop(); [this.tries, this.m, this.inLam] = sv; return; }
        case 'mref': if (e.o.k === 'name' && !this.has(e.o.v)) this.cls(e.o.v, e.line); return;
        case 'newarr': e.dims.forEach(d => this.e(d)); this.e(e.init); return; case 'init': e.els.forEach(x => this.e(x)); return;
        case 'assign': this.e(e.a); this.e(e.b); return; case 'inst': this.e(e.a); if (e.bind) this.env[this.env.length - 1].add(e.bind); return;
        case 'cast': this.tyOk(e.ty, e.line); this.e(e.a); return;
        case 'bin': if ((e.op === '==' || e.op === '!=') && (e.a.k === 'str' || e.b.k === 'str')) (this.vm.warn ||= []).push({ line: e.line, file: this.u.file, msg: `comparing text with ${e.op} compares references, not content. Use .equals("…")` }); this.e(e.a); this.e(e.b); return;
        default: for (const k of ['a', 'b', 'c', 'i', 'o']) if (e[k] && typeof e[k] === 'object') this.e(e[k]); (e.args || []).forEach(a => this.e(a));
      }
    }
    pkg(o) { let r = o; while (r.k === 'field') r = r.o; return r.k === 'name' && /^(java|org|javax)$/.test(r.v) && !this.has(r.v); }
    cls(n, line) { if (this.vm.cls.has(n) || /Helper$/.test(n) || /^(java|org|javax)$/.test(n)) return; if (WHERE[n]) return this.imp(n, line); if (KNOWN.has(n) || EXC[n] !== undefined) return; this.err(`cannot find symbol: variable ${n}`, line); }
  }

  let HASH = 1;
  class JavaExec {
    constructor(vm, proc) { this.vm = vm; this.p = proc; this.st = new Map(); }
    thr(name, msg, line) { const x = new Obj({ name }); x.msg = msg ?? null; x.line = line; x.exc = true; throw new JThrow(x); }
    *boot(c, m, args) { yield* this.initCls(c); yield* this.invoke(m, null, [new JArr('String', args)]); }
    *initCls(c) {
      if (this.st.has(c.name)) return; const s = {}; this.st.set(c.name, s); const sup = this.vm.cls.get(c.ext); if (sup) yield* this.initCls(sup);
      if (c.enumVals) c.enumVals.forEach((v, i) => { const o = new Obj(c); o.enumName = v; o.f.$ord = i; s[v] = o; });
      for (const f of c.fields) if (f.stat || c.kind === 'interface') s[f.id] = this.zero(f.type);
      const fr = { vars: new Map(), self: null, cls: c, up: null };
      for (const f of c.fields) if ((f.stat || c.kind === 'interface') && f.init) s[f.id] = this.coerce(yield* this.ev(f.init, fr, f.type), f.type, f.line);
      for (const b of c.inits) if (b.stat) yield* this.ex(b.b, fr);
    }
    zero(t) { if (t.dim) return null; if (t.name === 'boolean') return false; if (['double', 'float'].includes(t.name)) return new D(0); if (t.name === 'char') return new Ch('\0'); if (['int', 'long', 'short', 'byte'].includes(t.name)) return 0; return null; }
    coerce(v, t, line) {
      if (t.dim || t.name === 'var' || t.name === 'Object') return v; const n = t.name;
      if (DBL.has(n)) { if (typeof v === 'number' || v instanceof Ch) return new D(num(v)); if (typeof v === 'string' || typeof v === 'boolean') this.bad(v, n, line); if (v == null && n === 'double') this.thr('NullPointerException', null, line); return v; }
      if (INTS.has(n)) { if (v instanceof D) throw new Fatal(`incompatible types: possible lossy conversion from double to ${n}`, line); if (v instanceof Ch) return num(v); if (typeof v === 'string' || typeof v === 'boolean') this.bad(v, n, line); if (v == null && L.PRIM.has(n)) this.thr('NullPointerException', null, line); return v; }
      if (n === 'String') { if (v != null && typeof v !== 'string') this.bad(v, n, line); return v; } if (n === 'boolean' && typeof v !== 'boolean') this.bad(v, n, line); if (n === 'char' && typeof v === 'number') return new Ch(String.fromCharCode(v));
      return v;
    }
    bad(v, n, line) { throw new Fatal(`incompatible types: ${this.tn(v)} cannot be converted to ${n}`, line); }
    tn(v) { return v == null ? '<null>' : typeof v === 'number' ? 'int' : v instanceof D ? 'double' : typeof v === 'string' ? 'String' : typeof v === 'boolean' ? 'boolean' : v instanceof Ch ? 'char' : v instanceof JArr ? v.et + '[]' : v.cls?.name || v.jt || 'Object'; }
    *str(v) { if (v === null || v === undefined) return 'null'; if (typeof v === 'string') return v; if (v instanceof D) return dstr(v.v); if (v instanceof Ch) return v.c; if (typeof v === 'number' || typeof v === 'boolean') return String(v); if (v instanceof JArr) return '[' + (v.et === 'int' ? 'I' : v.et === 'byte' ? 'B' : 'Ljava.lang.' + v.et + ';') + '@' + (v.h ||= (0x1b6d3586 + HASH++ * 7919).toString(16)); if (v.exc) return exStr(v); if (v.enumName) return v.enumName; if (v instanceof Obj) { const m = this.vm.find(v.cls, 'toString', 0); if (m) return yield* this.invoke(m, v, []); return v.cls.name + '@' + (v.h ||= (0x1b6d3586 + HASH++ * 7919).toString(16)); } if (v.list) { const r = []; for (const x of v.list) r.push(yield* this.str(x)); return '[' + r.join(', ') + ']'; } if (v.map) { const r = []; for (const [k, x] of v.map) r.push(this.unkey(k, v) + '=' + (yield* this.str(x))); return '{' + r.join(', ') + '}'; } if (v.sb !== undefined) return v.sb; if (v.jt === 'InetAddress') return (v.host === 'localhost' ? 'localhost' : '') + '/' + (v.host === 'localhost' ? '127.0.0.1' : v.host); if (v.jt === 'SockAddr') return '/127.0.0.1:' + v.port; if (v.jt === 'Thread') return `Thread[${v.name},5,main]`; if (v.jt === 'Socket') return `Socket[addr=/127.0.0.1,port=${v.end?.rport},localport=${v.end?.port}]`; return (v.jt || 'Object') + '@1b6d3586'; }
    *invoke(m, self, args, cap) {
      if (m.native) return yield* m.native.call(this, self, args);
      const fr = { vars: new Map(), self, cls: m.cls, up: cap || null }; const va = m.ps.length && args.length !== m.ps.length;
      m.ps.forEach((p, i) => { if (va && i === m.ps.length - 1) fr.vars.set(p.id, { v: new JArr(p.type.name, args.slice(i)), t: p.type }); else fr.vars.set(p.id, { v: this.coerce(args[i], p.type, m.line), t: p.type }); });
      const run = function* () { const r = yield* this.ex(m.b, fr); return r instanceof Ret ? (m.ret && m.ret.name !== 'void' ? this.coerce(r.v, m.ret, m.line) : r.v) : undefined; }.bind(this);
      if (m.mods?.has('synchronized')) return yield* this.lock(self || m.cls, run); return yield* run();
    }
    *lock(o, f) { const me = this.p.cur; if (o.$own && o.$own !== me) yield { wait: () => !o.$own, why: 'lock' }; const first = !o.$own; o.$own = me; try { return yield* f(); } finally { if (first) o.$own = null; } }
    look(fr, id) { for (let f = fr; f; f = f.up) { const b = f.vars.get(id); if (b) return b; } return null; }
    *fieldBox(fr, id, line) {
      const b = this.look(fr, id); if (b) return b;
      for (let f = fr; f; f = f.up) { if (f.self && f.self.f && id in f.self.f) return new Proxy({}, { get: (_, k) => k === 'v' ? f.self.f[id] : f.self.ft?.[id], set: (_, k, v) => { f.self.f[id] = v; return true; } }); for (const c of this.vm.chain(f.cls)) { yield* this.initCls(c); const s = this.st.get(c.name); if (s && id in s) return { get v() { return s[id]; }, set v(x) { s[id] = x; }, t: c.fields.find(q => q.id === id)?.type }; if (c.outer) { const o = this.vm.cls.get(c.outer); yield* this.initCls(o); const s2 = this.st.get(o.name); if (s2 && id in s2) return { get v() { return s2[id]; }, set v(x) { s2[id] = x; }, t: o.fields.find(q => q.id === id)?.type }; } for (const i of c.impl) { const it = this.vm.cls.get(i); if (it) { yield* this.initCls(it); const s3 = this.st.get(i); if (id in s3) return { v: s3[id] }; } } } }
      return null;
    }

    /* statements */
    *ex(s, fr) {
      yield;
      switch (s.k) {
        case 'block': { const f = { ...fr, vars: new Map(), up: fr }; for (const x of s.b) { const r = yield* this.ex(x, f); if (r) return r; } return; }
        case 'expr': yield* this.ev(s.e, fr); return;
        case 'decl': for (const d of s.ds) { let v; if (d.init) { v = yield* this.ev(d.init, fr, d.type); v = this.coerce(v, d.type, d.line); } else v = undefined; fr.vars.set(d.id, { v, t: d.type.name === 'var' ? null : d.type }); } return;
        case 'if': if (this.tf(yield* this.ev(s.c, fr), s.line)) return yield* this.ex(s.a, fr); else if (s.b) return yield* this.ex(s.b, fr); return;
        case 'while': while (this.tf(yield* this.ev(s.c, fr), s.line)) { const r = yield* this.ex(s.b, fr); if (r === BRK) break; if (r && r !== CNT) return r; } return;
        case 'do': do { const r = yield* this.ex(s.b, fr); if (r === BRK) break; if (r && r !== CNT) return r; } while (this.tf(yield* this.ev(s.c, fr), s.line)); return;
        case 'for': { const f = { ...fr, vars: new Map(), up: fr }; if (s.i) yield* this.ex(s.i, f); while (!s.c || this.tf(yield* this.ev(s.c, f), s.line)) { const r = yield* this.ex(s.b, f); if (r === BRK) break; if (r && r !== CNT) return r; for (const u of s.u) yield* this.ev(u, f); } return; }
        case 'foreach': { const c = yield* this.ev(s.e, fr); if (c == null) this.thr('NullPointerException', null, s.line); const it = c instanceof JArr ? c.a : c.list ? c.list : null; if (!it) throw new Fatal('for-each not applicable to this expression', s.line); const n0 = it.length; for (let i = 0; i < it.length; i++) { if (c.list && it.length !== n0 && c.jt === 'ArrayList') this.thr('ConcurrentModificationException', null, s.line); const f = { ...fr, vars: new Map([[s.id, { v: it[i], t: s.ty }]]), up: fr }; const r = yield* this.ex(s.b, f); if (r === BRK) break; if (r && r !== CNT) return r; } return; }
        case 'return': return new Ret(s.e ? yield* this.ev(s.e, fr) : undefined);
        case 'break': return BRK; case 'continue': return CNT; case 'empty': return; case 'localclass': return;
        case 'throw': { const x = yield* this.ev(s.e, fr); if (x == null) this.thr('NullPointerException', null, s.line); if (!x.exc) throw new Fatal('only exceptions can be thrown', s.line); x.line ??= s.line; throw new JThrow(x); }
        case 'sync': { const o = yield* this.ev(s.e, fr); if (o == null) this.thr('NullPointerException', null, s.line); return yield* this.lock(o, () => this.ex(s.b, fr)); }
        case 'switch': {
          const v = yield* this.ev(s.e, fr); if (v == null) this.thr('NullPointerException', null, s.line); let hit = -1; const f = { ...fr, vars: new Map(), up: fr };
          for (let i = 0; i < s.cases.length && hit < 0; i++) for (const e of s.cases[i].vals) { if (v.enumName ? e.v === v.enumName : this.eq(v, yield* this.ev(e, fr), true)) { hit = i; break; } } if (hit < 0) hit = s.cases.findIndex(c => c.def); if (hit < 0) return;
          for (let i = hit; i < s.cases.length; i++) for (const x of s.cases[i].body) { const r = yield* this.ex(x, f); if (r === BRK) return; if (r) return r; } return;
        }
        case 'try': return yield* this.try_(s, fr);
      }
      throw new Fatal('unsupported statement ' + s.k, s.line);
    }
    *try_(s, fr) {
      let r, pend = null;
      const body = function* () {
        const f = { ...fr, vars: new Map(), up: fr }, open = []; let rr, ex = null;
        try { for (const q of s.res) { const v = yield* this.ev(q.e, f); f.vars.set(q.id, { v, t: null }); open.push(v); } rr = yield* this.ex(s.b, f); } catch (e) { ex = e; }
        for (const o of open.reverse()) if (o) try { yield* this.mcall(o, 'close', [], s.line); } catch (e) { ex ||= e; }
        if (ex) throw ex; return rr;
      }.bind(this);
      try { r = yield* body(); } catch (e) {
        let h = null; if (e instanceof JThrow) h = s.cs.find(c => c.tys.some(t => isa(e.ex.cls.name, t)));
        if (h) { const f = { ...fr, vars: new Map([[h.id, { v: e.ex }]]), up: fr }; if (!s.f) return yield* this.ex(h.b, f); try { r = yield* this.ex(h.b, f); } catch (e2) { pend = e2; } } else pend = e;
      }
      if (s.f && !(pend instanceof Exit)) { const q = yield* this.ex(s.f, fr); if (q) return q; } if (pend) throw pend; return r;
    }
    tf(v, line) { if (typeof v !== 'boolean') throw new Fatal(`incompatible types: ${this.tn(v)} cannot be converted to boolean`, line); return v; }
    eq(a, b, val) { if (a === b) return true; if (a == null || b == null) return (a ?? null) === (b ?? null); const n = x => typeof x === 'number' || x instanceof D || x instanceof Ch; if (n(a) && n(b)) return num(a) === num(b); return false; }

    /* expressions */
    *ev(e, fr, want) {
      switch (e.k) {
        case 'num': return e.dbl ? new D(e.v) : e.v; case 'str': return e.v; case 'chr': return new Ch(e.v); case 'bool': return e.v; case 'null': return null;
        case 'this': { for (let f = fr; f; f = f.up) if (f.self) return f.self; return null; }
        case 'name': { const b = yield* this.fieldBox(fr, e.v, e.line); if (!b) throw new Fatal(`cannot find symbol: variable ${e.v}`, e.line); if (b.v === undefined) throw new Fatal(`variable ${e.v} might not have been initialized`, e.line); return b.v; }
        case 'init': { const a = []; const et = want ? { ...want, dim: want.dim - 1 } : T('Object'); for (const x of e.els) a.push(this.coerce(yield* this.ev(x, fr, et), et, e.line)); return new JArr(et.name, a); }
        case 'newarr': { if (e.init) return yield* this.ev(e.init, fr, { name: e.name, dim: e.total }); const ds = []; for (const d of e.dims) ds.push(yield* this.ev(d, fr)); const mk = i => { if (ds[i] < 0) this.thr('NegativeArraySizeException', String(ds[i]), e.line); return new JArr(e.name, Array.from({ length: ds[i] }, () => i + 1 < ds.length ? mk(i + 1) : this.zero({ name: e.name, dim: e.total - ds.length }))); }; return mk(0); }
        case 'new': { const a = []; for (const x of e.args) a.push(yield* this.ev(x, fr)); return yield* this.make(e.name, a, e.line, e.body, fr); }
        case 'lambda': return { jt: 'Lambda', lam: e, fr };
        case 'mref': { const st = e.o.k === 'name' && !(yield* this.fieldBox(fr, e.o.v)); return { jt: 'Lambda', mref: e.m, cls: st ? e.o.v : null, o: st ? null : yield* this.ev(e.o, fr), fr }; }
        case 'un': { const v = yield* this.ev(e.a, fr); if (e.op === '!') return !this.tf(v, e.line); if (e.op === '-') return v instanceof D ? new D(-v.v) : int32(-num(v)); if (e.op === '~') return ~num(v); return v; }
        case 'bin': {
          if (e.op === '&&') return this.tf(yield* this.ev(e.a, fr), e.line) && this.tf(yield* this.ev(e.b, fr), e.line); if (e.op === '||') return this.tf(yield* this.ev(e.a, fr), e.line) || this.tf(yield* this.ev(e.b, fr), e.line);
          const A = yield* this.ev(e.a, fr), B = yield* this.ev(e.b, fr);
          if ((e.op === '==' || e.op === '!=') && typeof A === 'string' && typeof B === 'string') { const same = A === B && (e.a.k === e.b.k) && (e.a.k === 'str' || e.a.v === e.b.v); return e.op === '==' ? same : !same; } // Java compares references here
          return yield* this.binop(e.op, A, B, e.line, this.isL(e.a, fr) || this.isL(e.b, fr));
        }
        case 'tern': return this.tf(yield* this.ev(e.c, fr), e.line) ? yield* this.ev(e.a, fr) : yield* this.ev(e.b, fr);
        case 'inst': { const v = yield* this.ev(e.a, fr); const r = v != null && (typeof v === 'string' ? e.ty.name === 'String' : this.vm.subtype(v.cls?.name || v.jt, e.ty.name)); if (r && e.bind) fr.vars.set(e.bind, { v }); return r; }
        case 'cast': { const v = yield* this.ev(e.a, fr), n = e.ty.name; if (e.ty.dim) return v; if (['int', 'short', 'byte', 'long'].includes(n)) { const x = num(v); return n === 'long' ? Math.trunc(x) : n === 'byte' ? (x << 24) >> 24 : v instanceof D ? Math.max(-2147483648, Math.min(2147483647, Math.trunc(x) || 0)) : int32(x); } if (n === 'double' || n === 'float') return new D(num(v)); if (n === 'char') return new Ch(String.fromCharCode(num(v))); if (v instanceof Obj && this.vm.cls.has(n) && !this.vm.subtype(v.cls.name, n)) this.thr('ClassCastException', `class ${v.cls.name} cannot be cast to class ${n}`, e.line); return v; }
        case 'assign': return yield* this.assign(e, fr);
        case 'pre': case 'post': { const r = yield* this.lval(e.a, fr); const o = r.get(), nv = o instanceof D ? new D(o.v + (e.op === '++' ? 1 : -1)) : o instanceof Ch ? new Ch(String.fromCharCode(num(o) + (e.op === '++' ? 1 : -1))) : int32(o + (e.op === '++' ? 1 : -1)); r.set(nv); return e.k === 'pre' ? nv : o; }
        case 'index': { const r = yield* this.lval(e, fr); return r.get(); }
        case 'field': return yield* this.field(e, fr);
        case 'call': return yield* this.call(e, fr);
        case 'scall': { const a = []; for (const x of e.args) a.push(yield* this.ev(x, fr)); const self = yield* this.ev({ k: 'this' }, fr); const m = this.vm.find(this.vm.cls.get(fr.cls.ext), e.m, a.length); return m ? yield* this.invoke(m, self, a) : yield* this.mcall(self, e.m, a, e.line, true); }
        case 'ctor': { const a = []; for (const x of e.args) a.push(yield* this.ev(x, fr)); let f = fr; while (f && !f.self) f = f.up; if (e.which === 'this') yield* this.ctor(fr.cls, f.self, a, e.line, true); else { const s = this.vm.cls.get(fr.cls.ext); if (s) yield* this.ctor(s, f.self, a, e.line); else this.superInit(f.self, fr.cls.ext, a); } return; }
        case 'mcall': return yield* this.mcallE(e, fr);
        case 'classlit': return { jt: 'Class' }; case 'comma': yield* this.ev(e.a, fr); return yield* this.ev(e.b, fr);
      }
      throw new Fatal('unsupported expression ' + e.k, e.line);
    }
    superInit(self, ext, a) { if (self.exc) self.msg = a.length ? a[0] : null; if (ext === 'Thread' && a.length) { const s = a.find(x => typeof x === 'string'); if (s) self.tname = s; } if (ext === 'UnicastRemoteObject') self.exported = true; }
    isL(e, fr) { if (e.k === 'name') return this.look(fr, e.v)?.t?.name === 'long'; if (e.k === 'bin') return this.isL(e.a, fr) || this.isL(e.b, fr); return e.k === 'cast' ? e.ty.name === 'long' : e.k === 'num' && e.long; }
    *binop(op, a, b, line, lng) {
      if (op === '+' && (typeof a === 'string' || typeof b === 'string')) return (yield* this.str(a)) + (yield* this.str(b));
      if (op === '==') return this.eq(a, b, a === b && true); if (op === '!=') return !this.eq(a, b, a === b && true);
      const ok = v => typeof v === 'number' || v instanceof D || v instanceof Ch; if (typeof a === 'boolean' && typeof b === 'boolean') { if (op === '&') return a && b; if (op === '|') return a || b; if (op === '^') return a !== b; }
      if (a == null || b == null) this.thr('NullPointerException', null, line); if (!ok(a) || !ok(b)) throw new Fatal(`bad operand types for binary operator '${op}': ${this.tn(a)} and ${this.tn(b)}`, line);
      const d = a instanceof D || b instanceof D, x = num(a), y = num(b);
      switch (op) { case '<': return x < y; case '>': return x > y; case '<=': return x <= y; case '>=': return x >= y; }
      if (d) switch (op) { case '+': return new D(x + y); case '-': return new D(x - y); case '*': return new D(x * y); case '/': return new D(x / y); case '%': return new D(x % y); }
      const big = lng || Math.abs(x) > 2147483647 || Math.abs(y) > 2147483647, w = big ? Math.trunc : int32;
      switch (op) { case '+': return w(x + y); case '-': return w(x - y); case '*': return big ? x * y : Math.imul(x, y); case '/': if (!y) this.thr('ArithmeticException', '/ by zero', line); return w(Math.trunc(x / y)); case '%': if (!y) this.thr('ArithmeticException', '/ by zero', line); return x % y; case '<<': return x << y; case '>>': return x >> y; case '&': return x & y; case '|': return x | y; case '^': return x ^ y; }
    }
    *lval(a, fr) {
      if (a.k === 'name') { const b = yield* this.fieldBox(fr, a.v, a.line); if (!b) throw new Fatal(`cannot find symbol: variable ${a.v}`, a.line); return { get: () => b.v, set: v => b.v = v, t: b.t }; }
      if (a.k === 'index') { const o = yield* this.ev(a.a, fr), i = num(yield* this.ev(a.i, fr)); if (o == null) this.thr('NullPointerException', null, a.line); if (!(o instanceof JArr)) throw new Fatal('array required, but ' + this.tn(o) + ' found', a.line); if (i < 0 || i >= o.a.length) this.thr('ArrayIndexOutOfBoundsException', `Index ${i} out of bounds for length ${o.a.length}`, a.line); return { get: () => o.a[i], set: v => o.a[i] = v, t: o.a[i] instanceof D ? T('double') : null }; }
      if (a.k === 'field') { if (a.o.k === 'name' && !(yield* this.fieldBox(fr, a.o.v)) && this.vm.cls.has(a.o.v)) { const c = this.vm.cls.get(a.o.v); yield* this.initCls(c); const s = this.st.get(c.name); return { get: () => s[a.m], set: v => s[a.m] = v, t: c.fields.find(f => f.id === a.m)?.type }; } const o = yield* this.ev(a.o, fr); if (o == null) this.thr('NullPointerException', `Cannot read field "${a.m}" because value is null`, a.line); if (!o.f || !(a.m in o.f)) throw new Fatal(`cannot find symbol: variable ${a.m}`, a.line); return { get: () => o.f[a.m], set: v => o.f[a.m] = v, t: o.ft?.[a.m] }; }
      throw new Fatal('unexpected type: variable required', a.line);
    }
    *assign(e, fr) {
      const r = yield* this.lval(e.a, fr); let v = yield* this.ev(e.b, fr, r.t || undefined);
      if (e.op !== '=') { const o = r.get(); v = yield* this.binop(e.op.slice(0, -1), o, v, e.line, r.t?.name === 'long'); if (typeof o === 'number' && v instanceof D) v = Math.trunc(v.v); }
      if (r.t) v = this.coerce(v, r.t, e.line); r.set(v); return v;
    }
    *field(e, fr) {
      const o = e.o;
      if (o.k === 'name' && !(yield* this.fieldBox(fr, o.v))) {
        const c = this.vm.cls.get(o.v); if (c) { yield* this.initCls(c); for (const k of this.vm.chain(c)) { const s = this.st.get(k.name); if (s && e.m in s) return s[e.m]; } throw new Fatal(`cannot find symbol: variable ${e.m} in class ${o.v}`, e.line); }
        const S = { System: { out: { jt: 'PrintStream' }, err: { jt: 'PrintStream', err: true }, in: { jt: 'StdIn' } }, Integer: { MAX_VALUE: 2147483647, MIN_VALUE: -2147483648 }, Math: { PI: new D(Math.PI) }, Double: { NaN: new D(NaN) }, StandardCharsets: { UTF_8: 'UTF-8' }, TimeUnit: { SECONDS: 1000, MILLISECONDS: 1 } }[o.v]; if (S && e.m in S) return S[e.m]; if (/^(java|org|javax)$/.test(o.v)) return { jt: 'Pkg' }; throw new Fatal(`cannot find symbol: variable ${o.v}`, e.line);
      }
      const v = yield* this.ev(o, fr); if (v == null) this.thr('NullPointerException', `Cannot read field "${e.m}" because value is null`, e.line);
      if (v.jt === 'Pkg') return { jt: 'Pkg', cls: e.m }; if (v instanceof JArr && e.m === 'length') return v.a.length; if (typeof v === 'string' && e.m === 'length') throw new Fatal('cannot find symbol: variable length (for a String, write length() with parentheses)', e.line);
      if (v.f && e.m in v.f) return v.f[e.m]; if (v instanceof Obj) { const s = this.st.get(v.cls.name); if (s && e.m in s) return s[e.m]; } throw new Fatal(`cannot find symbol: variable ${e.m}`, e.line);
    }
    *call(e, fr) {
      const a = []; for (const x of e.args) a.push(yield* this.ev(x, fr));
      for (let f = fr; f; f = f.up) { if (!f.cls) continue; const base = f.self instanceof Obj ? f.self.cls : f.cls; const m = this.vm.findBest(base, e.f, a) || (base !== f.cls && this.vm.findBest(f.cls, e.f, a)); if (m) { if (!m.stat && !f.self) throw new Fatal(`non-static method ${e.f}() cannot be referenced from a static context`, e.line); return yield* this.invoke(m, m.stat ? null : f.self, a); } if (f.cls.outer) { const o = this.vm.cls.get(f.cls.outer), k = this.vm.findBest(o, e.f, a); if (k) { yield* this.initCls(o); return yield* this.invoke(k, null, a); } } if (f.self && (!f.up || f.up.self !== f.self) && this.vm.builtinBase(f.cls)) { return yield* this.mcall(f.self, e.f, a, e.line, true); } }
      throw new Fatal(`cannot find symbol: method ${e.f}()`, e.line);
    }
    *ctor(c, o, a, line, self) {
      const k = c.ctors.filter(x => x.ps.length === a.length); const ct = k.length > 1 ? k.find(x => x.ps.every((p, i) => fits(p.type, a[i]))) || k[0] : k[0];
      const fr = { vars: new Map(), self: o, cls: c, up: null }; const first = ct?.b.b[0]; const expl = first?.k === 'expr' && first.e.k === 'ctor';
      if (!self) { if (!expl || first.e.which === 'super') { } if (!expl) { const s = this.vm.cls.get(c.ext); if (s) yield* this.ctor(s, o, [], line); else this.superInit(o, c.ext, []); } if (!(expl && first.e.which === 'this')) { for (const f of c.fields) if (!f.stat) { o.f[f.id] = this.zero(f.type); o.ft[f.id] = f.type; } for (const f of c.fields) if (!f.stat && f.init) o.f[f.id] = this.coerce(yield* this.ev(f.init, o.cap ? { ...fr, up: o.cap } : fr, f.type), f.type, f.line); for (const b of c.inits) if (!b.stat) yield* this.ex(b.b, fr); } }
      if (ct) { yield* this.invoke({ ...ct, cls: c }, o, a); }
    }
    *make(n, a, line, body, fr) {
      const c = this.vm.cls.get(n);
      if (c || body) {
        let k = c; if (body) { k = Object.assign(body, { name: n + '$1', kind: 'class', ext: c && c.kind === 'class' ? n : (['Thread'].includes(n) ? n : null), impl: c && c.kind === 'class' ? [] : [n], mods: new Set() }); this.vm.link(k); }
        yield* this.initCls(k); const o = new Obj(k); o.ft = {}; if (EXC[k.name] !== undefined) o.exc = true; if (body) { o.cap = fr; for (const ms of Object.values(k.mt)) ms.forEach(m => m.cap = fr); if (c && c.kind === 'class') yield* this.ctor(c, o, a, line); for (const f of k.fields) { o.f[f.id] = this.zero(f.type); o.ft[f.id] = f.type; if (f.init) o.f[f.id] = this.coerce(yield* this.ev(f.init, fr, f.type), f.type); } } else yield* this.ctor(c, o, a, line);
        for (const q of this.vm.chain(k)) if (q.ext === 'UnicastRemoteObject') this.p.exported = true; return o;
      }
      if (EXC[n] !== undefined) { const x = new Obj({ name: n }); x.exc = true; x.msg = a.length && !a[0]?.exc ? a[0] : null; x.line = line; return x; }
      const p = this.p, J = this;
      switch (n) {
        case 'Object': return { jt: 'Object' };
        case 'ServerSocket': { if (!a.length) return { jt: 'ServerSocket' }; if (a[0] < 0 || a[0] > 65535) this.thr('IllegalArgumentException', 'Port value out of range: ' + a[0], line); const l = netListen(p, a[0] || p.net.eph++, a[1]); if (!l) this.thr('BindException', 'Address already in use (Bind failed)', line); p.note('ServerSocket'); return { jt: 'ServerSocket', l }; }
        case 'Socket': { if (!a.length) return { jt: 'Socket' }; const s = { jt: 'Socket' }; this.conn(s, typeof a[0] === 'string' ? a[0] : a[0].host, a[1], line); return s; }
        case 'DatagramSocket': { const u = udpOpen(p, a[0] || 0); if (!u) this.thr('BindException', 'Address already in use', line); p.note('DatagramSocket'); return { jt: 'DatagramSocket', u }; }
        case 'DatagramPacket': return { jt: 'DatagramPacket', buf: a[0], len: a[1], host: a[2]?.host, port: a[3] };
        case 'InetSocketAddress': return { jt: 'ISA', host: typeof a[0] === 'string' ? a[0] : 'localhost', port: a.length > 1 ? a[1] : a[0] };
        case 'InputStreamReader': case 'BufferedInputStream': case 'DataInputStream': return { jt: n, src: a[0] }; case 'BufferedReader': if (a[0]?.jt === 'SIn' || a[0]?.jt === 'StdIn') throw new Fatal('incompatible types: InputStream cannot be converted to Reader (wrap it: new BufferedReader(new InputStreamReader(...)))', line); return { jt: n, src: a[0] };
        case 'Scanner': return { jt: n, src: typeof a[0] === 'string' ? { str: a[0] } : a[0] };
        case 'OutputStreamWriter': case 'BufferedOutputStream': return { jt: n, dst: a[0] }; case 'BufferedWriter': case 'DataOutputStream': return { jt: n, dst: a[0], pend: '' }; case 'PrintWriter': return { jt: n, dst: a[0], auto: a[1] === true, pend: '' };
        case 'Thread': { const t = { jt: 'Thread', run: a.find(x => x && typeof x !== 'string'), name: a.find(x => typeof x === 'string') || 'Thread-' + (p.tn = (p.tn ?? -1) + 1) }; return t; }
        case 'StringBuilder': case 'StringBuffer': return { jt: 'StringBuilder', sb: typeof a[0] === 'string' ? a[0] : '' };
        case 'ArrayList': case 'LinkedList': case 'CopyOnWriteArrayList': case 'HashSet': case 'LinkedHashSet': case 'TreeSet': { const l = { jt: n, list: a[0]?.list ? [...a[0].list] : [], set: /Set/.test(n) }; return l; }
        case 'HashMap': case 'ConcurrentHashMap': case 'LinkedHashMap': case 'TreeMap': case 'Hashtable': return { jt: n, map: new Map(), ks: new Map() };
        case 'String': return a[0] instanceof JArr ? String.fromCharCode(...(a.length >= 3 ? a[0].a.slice(a[1], a[1] + a[2]) : a[0].a).map(num)) : (a[0] ?? '');
      }
      throw new Fatal(`cannot find symbol: class ${n}`, line);
    }
    conn(s, h, port, line) { const r = netConnect(this.p, h, port); if (r.e === 'host') this.thr('UnknownHostException', h, line); if (r.e) this.thr('ConnectException', 'Connection refused', line); s.end = r.end; this.p.note('Socket'); }
    key(k) { return k == null ? 'n' : typeof k === 'string' ? 's' + k : typeof k === 'object' && !(k instanceof D) && !(k instanceof Ch) ? (k.h$ ||= 'o' + HASH++) : 'v' + num(k); }
    unkey(k, m) { const v = m.ks.get(k); return v == null ? 'null' : v instanceof D ? dstr(v.v) : v instanceof Ch ? v.c : v.cls ? v.cls.name : String(v); }

    *mcallE(e, fr) {
      let a = null; const args = function* () { const r = []; for (const x of e.args) r.push(yield* this.ev(x, fr)); return r; }.bind(this);
      if (e.o.k === 'name' && !(yield* this.fieldBox(fr, e.o.v))) { a = yield* args(); const c = this.vm.cls.get(e.o.v); if (c) { yield* this.initCls(c); const m = this.vm.findBest(c, e.m, a); if (m) { if (!m.stat) throw new Fatal(`non-static method ${e.m}() cannot be referenced from a static context`, e.line); return yield* this.invoke(m, null, a); } if (c.enumVals && e.m === 'values') return new JArr(c.name, c.enumVals.map(v => this.st.get(c.name)[v])); throw new Fatal(`cannot find symbol: method ${e.m}() in class ${e.o.v}`, e.line); } return yield* this.stat(e.o.v, e.m, a, e.line); }
      const o = yield* this.ev(e.o, fr); a = yield* args(); if (o?.jt === 'Pkg') return yield* this.stat(o.cls, e.m, a, e.line);
      if (o == null) this.thr('NullPointerException', `Cannot invoke "${e.m}()" because value is null`, e.line); return yield* this.mcall(o, e.m, a, e.line);
    }
    *fn(f, args) {
      if (f.lam) { const fr = { vars: new Map(f.lam.params.map((p, i) => [p, { v: args[i] }])), self: null, cls: f.fr.cls, up: f.fr }; if (f.lam.expr) return yield* this.ev(f.lam.expr, fr); const r = yield* this.ex(f.lam.body, fr); return r instanceof Ret ? r.v : undefined; }
      if (f.mref) { if (f.cls) { const c = this.vm.cls.get(f.cls); if (c) { const m = this.vm.findBest(c, f.mref, args); if (m?.stat) return yield* this.invoke(m, null, args); } return yield* this.mcall(args[0], f.mref, args.slice(1)); } return yield* this.mcall(f.o, f.mref, args); }
      for (const n of ['run', 'accept', 'apply', 'test', 'compare', 'call']) { const m = this.vm.find(f.cls, n, args.length); if (m) return yield* this.invoke(m, f, args, m.cap); } throw new Fatal('not callable');
    }
    net$(f) { return this.p.net; }
    *stat(c, m, a, line) {
      const p = this.p;
      switch (c + '.' + m) {
        case 'Integer.parseInt': case 'Integer.valueOf': case 'Long.parseLong': case 'Short.parseShort': { const s = a[0]; if (typeof s === 'number') return s; if (s == null) this.thr('NumberFormatException', 'Cannot parse null string: null', line); if (!/^[+-]?\d+$/.test(s)) this.thr('NumberFormatException', `For input string: "${s}"`, line); return parseInt(s); }
        case 'Double.parseDouble': case 'Double.valueOf': case 'Float.parseFloat': { const s = a[0]; if (typeof s !== 'string') { if (s == null) this.thr('NullPointerException', null, line); return new D(num(s)); } const t = s.trim(); if (!t) this.thr('NumberFormatException', 'empty String', line); if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?[dDfF]?$/.test(t)) this.thr('NumberFormatException', `For input string: "${s}"`, line); return new D(parseFloat(t)); }
        case 'Integer.toString': case 'String.valueOf': case 'Double.toString': case 'Boolean.toString': case 'Objects.toString': case 'Long.toString': return yield* this.str(a[0]);
        case 'Boolean.parseBoolean': return String(a[0]).toLowerCase() === 'true'; case 'Double.compare': case 'Integer.compare': return Math.sign(num(a[0]) - num(a[1])); case 'Double.isNaN': return Number.isNaN(num(a[0])); case 'Character.isDigit': return /\d/.test(a[0].c); case 'Character.toUpperCase': return new Ch(a[0].c.toUpperCase());
        case 'String.format': return yield* this.fmt(a[0], a.slice(1), line); case 'String.join': { const r = []; for (const x of (a[1].list || (a[1] instanceof JArr ? a[1].a : a.slice(1)))) r.push(yield* this.str(x)); return r.join(a[0]); }
        case 'System.exit': throw new Exit(a[0]); case 'System.currentTimeMillis': return Math.floor(p.w.clock) + 1; case 'System.nanoTime': return p.w.steps * 1000; case 'System.setSecurityManager': case 'System.setProperty': return null; case 'System.getProperty': return null; case 'System.lineSeparator': return '\n';
        case 'Thread.sleep': yield { wait: () => false, ms: num(a[0]), why: 'sleep' }; return; case 'TimeUnit.sleep': return; case 'Thread.currentThread': return p.cur.jobj || (p.cur.jobj = { jt: 'Thread', name: p.cur.name, th: p.cur });
        case 'Math.abs': return a[0] instanceof D ? new D(Math.abs(a[0].v)) : Math.abs(a[0]); case 'Math.max': case 'Math.min': { const r = Math[m](num(a[0]), num(a[1])); return a[0] instanceof D || a[1] instanceof D ? new D(r) : r; } case 'Math.sqrt': case 'Math.pow': case 'Math.floor': case 'Math.ceil': case 'Math.random': return new D(Math[m](...a.map(num))); case 'Math.round': return Math.round(num(a[0]));
        case 'InetAddress.getByName': if (!hostOk(a[0])) this.thr('UnknownHostException', a[0], line); return { jt: 'InetAddress', host: a[0] }; case 'InetAddress.getLocalHost': case 'InetAddress.getLoopbackAddress': return { jt: 'InetAddress', host: 'localhost' };
        case 'Arrays.toString': { const r = []; for (const x of a[0].a) r.push(yield* this.str(x)); return '[' + r.join(', ') + ']'; } case 'Arrays.asList': case 'List.of': return { jt: 'ArrayList', list: a.length === 1 && a[0] instanceof JArr ? [...a[0].a] : a }; case 'Arrays.copyOf': return new JArr(a[0].et, Array.from({ length: a[1] }, (_, i) => a[0].a[i] ?? 0)); case 'Arrays.equals': return a[0].a.length === a[1].a.length && a[0].a.every((x, i) => this.eq(x, a[1].a[i], true)); case 'Arrays.deepToString': { const g = v => v instanceof JArr ? '[' + v.a.map(g).join(', ') + ']' : v instanceof D ? dstr(v.v) : String(v); return g(a[0]); }
        case 'Collections.synchronizedList': case 'Collections.unmodifiableList': case 'Collections.synchronizedMap': case 'Collections.synchronizedSet': return a[0]; case 'ConcurrentHashMap.newKeySet': return { jt: 'HashSet', list: [], set: true };
        case 'Executors.newFixedThreadPool': return { jt: 'Executor', n: a[0], act: 0 }; case 'Executors.newCachedThreadPool': case 'Executors.newVirtualThreadPerTaskExecutor': return { jt: 'Executor', n: 1e9, act: 0 }; case 'Executors.newSingleThreadExecutor': return { jt: 'Executor', n: 1, act: 0 };
        /* RMI */
        case 'LocateRegistry.createRegistry': { if (p.net.reg.has(a[0])) this.thr('ServerException', 'internal error: ObjID already in use', line); p.net.reg.add(a[0]); p.exported = true; p.net.ev('listen', p.name, '', 'rmiregistry on port ' + a[0]); p.note('createRegistry'); p.owned.add({ release: () => p.net.reg.delete(a[0]) }); return { jt: 'Registry', port: a[0] }; }
        case 'LocateRegistry.getRegistry': return { jt: 'Registry', port: typeof a[0] === 'number' ? a[0] : a[1] ?? 1099, host: typeof a[0] === 'string' ? a[0] : 'localhost' };
        case 'Naming.rebind': case 'Naming.bind': case 'Naming.lookup': case 'Naming.unbind': { const u = /^(?:rmi:)?(?:\/\/([^:/]*)(?::(\d+))?\/)?([^/]+)$/.exec(a[0] || ''); if (!u) this.thr('MalformedURLException', 'invalid URL: ' + a[0], line); const r = { jt: 'Registry', port: +(u[2] || 1099), host: u[1] || 'localhost' }; return yield* this.registry(r, m, [u[3], a[1]], line); }
        case 'UnicastRemoteObject.exportObject': a[0].exported = true; p.exported = true; return a[0]; case 'UnicastRemoteObject.unexportObject': p.exported = false; return true;
        /* CORBA */
        case 'ORB.init': return { jt: 'ORB' }; case 'POAHelper.narrow': return a[0]; case 'Paths.get': case 'Path.of': return { jt: 'Path', s: a[0] };
        case 'Files.write': p.net.files.set(a[0].s, a[1] instanceof JArr ? String.fromCharCode(...a[1].a) : a[1]); return a[0]; case 'Files.writeString': p.net.files.set(a[0].s, a[1]); return a[0]; case 'Files.readAllBytes': case 'Files.readString': { const f = p.net.files.get(a[0].s); if (f == null) this.thr('FileNotFoundException', a[0].s + ' (start the server first: it writes this file)', line); return m === 'readString' ? f : new JArr('byte', [...f].map(q => q.charCodeAt(0))); }
      }
      if (/Helper$/.test(c) && m === 'narrow') return a[0]; if (/Helper$/.test(c) && m === 'id') return 'IDL:' + c;
      throw new Fatal(`cannot find symbol: method ${m}(${a.length ? '…' : ''}) in class ${c}`, line);
    }
    *registry(r, m, a, line) {
      const N = this.p.net; if (!hostOk(r.host || 'localhost')) this.thr('UnknownHostException', r.host, line); if (!N.reg.has(r.port)) this.thr('RemoteException', `Connection refused to host: ${r.host || 'localhost'}; no rmiregistry is running on port ${r.port}`, line); const k = r.port + '/' + a[0];
      if (m === 'lookup') { const t = N.rmi.get(k); N.ev('data', this.p.name, 'rmiregistry', `lookup("${a[0]}")`); if (!t) this.thr('NotBoundException', a[0], line); this.p.note('lookup'); return this.stub(t); }
      if (m === 'unbind') { N.rmi.delete(k); return; } if (m === 'list') return new JArr('String', [...N.rmi.keys()].map(x => x.split('/')[1])); if (m === 'bind' && N.rmi.has(k)) this.thr('AlreadyBoundException', a[0], line);
      if (!(a[1] instanceof Obj) || !this.remoteIf(a[1].cls).length) throw new Fatal(`incompatible types: ${this.tn(a[1])} cannot be converted to Remote (the interface must extend Remote)`, line); if (!a[1].exported && !this.vm.chain(a[1].cls).some(c => c.ext === 'UnicastRemoteObject')) this.thr('RemoteException', 'object not exported: extend UnicastRemoteObject or call UnicastRemoteObject.exportObject()', line);
      N.rmi.set(k, { o: a[1], vm: this, p: this.p, kind: 'rmi' }); this.p.note('bind'); N.ev('data', this.p.name, 'rmiregistry', `${m}("${a[0]}")`);
    }
    remoteIf(c) { const r = new Set(); const go = n => { const k = this.vm.cls.get(n); if (!k) return; if (k.impl.includes('Remote')) r.add(k); k.impl.forEach(go); if (k.ext) go(k.ext); }; go(c.name); return [...r]; }
    stub(t) { return { jt: 'Stub', t }; }
    *remote(s, m, a, line) {
      const t = s.t, N = this.p.net; if (t.p.exit != null) this.thr(t.kind === 'rmi' ? 'RemoteException' : 'COMM_FAILURE', 'Connection refused: the server is no longer running', line);
      const mt = t.vm.vm.findBest(t.o.cls, m, a); if (!mt) throw new Fatal(`cannot find symbol: method ${m}()`, line); if (t.kind === 'rmi') { const ok = t.vm.remoteIf(t.o.cls).some(i => i.mt[m]); if (!ok) throw new Fatal(`cannot find symbol: method ${m}() is not declared in the remote interface`, line); }
      const show = yield* this.str(new JArr('x', [])); const as = []; for (const x of a) as.push(x?.f ? x.cls.name : yield* this.str(x)); N.ev('data', this.p.name, t.p.name, `${t.kind === 'rmi' ? 'RMI' : 'IIOP'} call ${m}(${as.join(', ')})`); this.p.note('remote');
      let done = false, r, er; const self = this; t.p.spawn((function* () { try { r = yield* t.vm.invoke(mt, t.o, a); } catch (e) { if (e instanceof JThrow) er = e; else throw e; } finally { done = true; } })(), 'RMI TCP Connection', true);
      yield { wait: () => done || t.p.exit != null, why: 'remote call' }; if (er) { N.ev('data', t.p.name, self.p.name, 'exception ' + exStr(er.ex)); throw er; } if (!done) this.thr('RemoteException', 'the server stopped during the call', line); N.ev('data', t.p.name, this.p.name, 'result ' + (r?.f ? r.cls.name : yield* this.str(r ?? null))); return r;
    }
    *fmt(f, a, line) { if (a.length === 1 && a[0] instanceof JArr) a = a[0].a; const r = []; const cs = [...f.matchAll(/%[-+0 #,\d.]*([a-zA-Z%])/g)].map(x => x[1]).filter(c => c !== '%' && c !== 'n'); for (let i = 0; i < a.length; i++) r.push(cs[i] === 's' ? yield* this.str(a[i]) : a[i]); try { return format(f, r, true); } catch (e) { if (e.ife) this.thr('IllegalArgumentException', e.ife, line); throw e; } }

    /* reading */
    root(x) { while (x && x.src) x = x.src; return x; }
    sink(x) { while (x && x.dst) x = x.dst; return x; }
    *line(o, line) {
      const s = this.root(o); if (s.str !== undefined) { if (!s.str) return null; const i = s.str.indexOf('\n'); const r = i < 0 ? s.str : s.str.slice(0, i); s.str = i < 0 ? '' : s.str.slice(i + 1); return r; }
      if (s.jt === 'StdIn') { const p = this.p; yield { wait: () => p.stdin.includes('\n') || p.stdinEof, why: 'stdin' }; const i = p.stdin.indexOf('\n'); if (i < 0) { const r = p.stdin; p.stdin = ''; return r || null; } const r = p.stdin.slice(0, i); p.stdin = p.stdin.slice(i + 1); return r; }
      if (s.jt === 'SIn') { const e = s.end; if (e.closed) this.thr('SocketException', 'Socket closed', line); const to = yield { wait: () => e.buf.includes('\n') || e.eof || e.closed, ms: s.sock?.to || null, why: 'readLine() on a socket' }; if (!e.buf.includes('\n') && !e.eof && !e.closed && to) this.thr('SocketTimeoutException', 'Read timed out', line); if (e.closed) this.thr('SocketException', 'Socket closed', line); const i = e.buf.indexOf('\n'); if (i < 0) { const r = e.buf; e.buf = ''; return r || null; } const r = e.buf.slice(0, i).replace(/\r$/, ''); e.buf = e.buf.slice(i + 1); return r; }
      throw new Fatal('cannot read from ' + (s.jt || 'this'), line);
    }
    *put(o, s, line, flush) {
      if (o.jt === 'PrintStream') { this.p.print(s, o.err); return; }
      if (o.pend !== undefined) { o.pend += s; if (flush) yield* this.flush(o, line); return; } const k = this.sink(o); if (k.jt === 'SOut') { if (netSend(k.end, s) < 0 && !/PrintWriter/.test(o.top || '')) this.thr('SocketException', k.end.closed ? 'Socket closed' : 'Broken pipe', line); } else if (k.jt === 'PrintStream') this.p.print(s);
    }
    *flush(o, line) { if (o.pend) { const s = o.pend; o.pend = ''; if (o.dst?.pend !== undefined) { o.dst.pend += s; yield* this.flush(o.dst, line); } else yield* this.put({ dst: o.dst, top: o.jt }, s, line); } }
    closeEnd(e) { if (e) netClose(e); }

    *mcall(o, m, a, line, noUser) {
      if (o === null || o === undefined) this.thr('NullPointerException', `Cannot invoke "${m}()" because value is null`, line);
      const p = this.p, S = v => this.str(v);
      if (o instanceof Obj && o.cls.mt && !noUser) { const u = this.vm.findBest(o.cls, m, a); if (u) return yield* this.invoke(u, o, a, u.cap); }
      if (o.exc) { switch (m) { case 'getMessage': case 'getLocalizedMessage': return o.msg; case 'printStackTrace': p.print(exStr(o) + '\n' + (o.line ? `\tat line ${o.line}\n` : ''), true); return; case 'toString': return exStr(o); case 'getCause': return null; } }
      if (o instanceof Obj || o.jt === 'Thread') {
        const isT = o.jt === 'Thread' || this.vm.chain(o.cls).some(c => c.ext === 'Thread');
        if (isT) switch (m) {
          case 'start': { if (o.started) this.thr('IllegalStateException', 'thread already started', line); o.started = true; p.note('Thread'); const J = this; o.th = p.spawn((function* () { if (o.jt === 'Thread') { if (o.run) yield* J.fn(o.run, []); } else yield* J.mcall(o, 'run', [], line); })(), o.name || o.tname || 'Thread-' + (p.tn = (p.tn ?? -1) + 1), o.daemon); o.name = o.th.name; o.th.jobj = o; return; }
          case 'run': if (o.jt === 'Thread' && o.run) yield* this.fn(o.run, []); return; case 'join': if (o.th) yield { wait: () => o.th.done, ms: a.length ? num(a[0]) : null, why: 'join' }; return; case 'setDaemon': o.daemon = a[0]; return; case 'setName': o.name = a[0]; return; case 'getName': return o.name || o.tname || 'Thread-0'; case 'getId': case 'threadId': return (o.th?.id ?? 0) + 1; case 'interrupt': return; case 'isInterrupted': return false; case 'isAlive': return !!o.th && !o.th.done; case 'setPriority': return;
        }
        switch (m) { case 'toString': return yield* S(o); case 'equals': return o === a[0]; case 'hashCode': return 31; case 'name': return o.enumName; case 'ordinal': return o.f.$ord; case 'getClass': return { jt: 'Class', n: o.cls?.name }; case '_this': return o; }
        throw new Fatal(`cannot find symbol: method ${m}() in class ${o.cls?.name || o.jt}`, line);
      }
      if (typeof o === 'string') {
        const q = a[0]; switch (m) {
          case 'equals': return o === q; case 'equalsIgnoreCase': return typeof q === 'string' && o.toLowerCase() === q.toLowerCase(); case 'length': return o.length; case 'trim': case 'strip': return o.trim(); case 'isEmpty': return !o; case 'isBlank': return !o.trim(); case 'startsWith': return o.startsWith(q); case 'endsWith': return o.endsWith(q); case 'contains': return o.includes(yield* S(q));
          case 'substring': if (q < 0 || q > o.length || (a[1] ?? o.length) > o.length || (a[1] ?? o.length) < q) this.thr('StringIndexOutOfBoundsException', `begin ${q}, end ${a[1] ?? o.length}, length ${o.length}`, line); return o.substring(q, a[1]); case 'charAt': if (q < 0 || q >= o.length) this.thr('StringIndexOutOfBoundsException', `index ${q}, length ${o.length}`, line); return new Ch(o[q]);
          case 'indexOf': return o.indexOf(yield* S(q), a[1]); case 'lastIndexOf': return o.lastIndexOf(yield* S(q)); case 'toUpperCase': return o.toUpperCase(); case 'toLowerCase': return o.toLowerCase(); case 'replace': return o.split(yield* S(q)).join(yield* S(a[1])); case 'replaceAll': return o.replace(new RegExp(q, 'g'), a[1]); case 'concat': return o + q; case 'matches': return new RegExp('^(?:' + q + ')$').test(o); case 'compareTo': return o < q ? -1 : o > q ? 1 : 0; case 'hashCode': { let h = 0; for (const c of o) h = int32(Math.imul(h, 31) + c.charCodeAt(0)); return h; } case 'toString': return o; case 'repeat': return o.repeat(q);
          case 'split': { let r = o.split(new RegExp(q)); if (a[1] > 0 && r.length > a[1]) { const re = new RegExp(q, 'g'); r = []; let pos = 0, mm; while (r.length < a[1] - 1 && (mm = re.exec(o))) { r.push(o.slice(pos, mm.index)); pos = mm.index + mm[0].length; } r.push(o.slice(pos)); } else if (!a[1]) while (r.length > 1 && r[r.length - 1] === '') r.pop(); return new JArr('String', r); }
          case 'toCharArray': return new JArr('char', [...o].map(c => new Ch(c))); case 'getBytes': return new JArr('byte', [...o].map(c => c.charCodeAt(0))); case 'format': case 'formatted': return yield* this.fmt(o, a, line); case 'chars': break;
        } throw new Fatal(`cannot find symbol: method ${m}() in class String`, line);
      }
      if (o.jt === 'Stub') { if (m === 'toString') return 'Proxy[remote reference]'; return yield* this.remote(o, m, a, line); }
      if (o instanceof JArr) { if (m === 'clone') return new JArr(o.et, [...o.a]); throw new Fatal(`cannot find symbol: method ${m}() on an array` + (m === 'length' ? ' (for arrays, write .length without parentheses)' : ''), line); }
      if (o instanceof D || typeof o === 'number' || o instanceof Ch || typeof o === 'boolean') { switch (m) { case 'equals': return this.eq(o, a[0], true); case 'intValue': return Math.trunc(num(o)); case 'doubleValue': return new D(num(o)); case 'toString': return yield* S(o); case 'compareTo': return Math.sign(num(o) - num(a[0])); } throw new Fatal(`${this.tn(o)} cannot be dereferenced`, line); }
      if (o.sb !== undefined) { switch (m) { case 'append': o.sb += yield* S(a[0]); return o; case 'reverse': o.sb = [...o.sb].reverse().join(''); return o; case 'toString': return o.sb; case 'length': return o.sb.length; case 'insert': o.sb = o.sb.slice(0, a[0]) + (yield* S(a[1])) + o.sb.slice(a[0]); return o; case 'charAt': return new Ch(o.sb[a[0]]); case 'setLength': o.sb = o.sb.slice(0, a[0]); return; case 'deleteCharAt': o.sb = o.sb.slice(0, a[0]) + o.sb.slice(a[0] + 1); return o; case 'isEmpty': return !o.sb; } }
      if (o.list) {
        const l = o.list, idx = i => { if (i < 0 || i >= l.length) this.thr('IndexOutOfBoundsException', `Index ${i} out of bounds for length ${l.length}`, line); return i; };
        const find = function* (x) { for (let i = 0; i < l.length; i++) { if (this.eq(l[i], x, true)) return i; if (l[i] instanceof Obj && x != null) { const u = this.vm.find(l[i].cls, 'equals', 1); if (u && (yield* this.invoke(u, l[i], [x]))) return i; } } return -1; }.bind(this);
        switch (m) { case 'add': if (a.length === 2) l.splice(a[0], 0, a[1]); else { if (o.set && (yield* find(a[0])) >= 0) return false; l.push(a[0]); } return true; case 'addAll': l.push(...a[0].list); return true; case 'get': return l[idx(a[0])]; case 'set': { const v = l[idx(a[0])]; l[a[0]] = a[1]; return v; } case 'size': return l.length; case 'isEmpty': return !l.length; case 'clear': l.length = 0; return; case 'contains': return (yield* find(a[0])) >= 0; case 'indexOf': return yield* find(a[0]); case 'remove': { if (typeof a[0] === 'number' && !o.set) return l.splice(idx(a[0]), 1)[0]; const i = yield* find(a[0]); if (i < 0) return false; l.splice(i, 1); return true; } case 'removeIf': { const k = []; let h = false; for (const x of [...l]) if (yield* this.fn(a[0], [x])) h = true; else k.push(x); l.splice(0, l.length, ...k); return h; } case 'forEach': for (const x of [...l]) yield* this.fn(a[0], [x]); return; case 'toArray': return new JArr(a[0]?.et || 'Object', [...l]); case 'iterator': { let i = 0; return { jt: 'Iterator', it: { has: () => i < l.length, next: () => l[i++], rm: () => l.splice(--i, 1) } }; } case 'toString': return yield* S(o); case 'stream': break; }
      }
      if (o.it) switch (m) { case 'hasNext': return o.it.has(); case 'next': return o.it.next(); case 'remove': o.it.rm(); return; }
      if (o.map) { const k = this.key(a[0]); switch (m) { case 'put': { const v = o.map.get(k) ?? null; o.map.set(k, a[1]); o.ks.set(k, a[0]); return v; } case 'get': return o.map.get(k) ?? null; case 'getOrDefault': return o.map.has(k) ? o.map.get(k) : a[1]; case 'containsKey': return o.map.has(k); case 'containsValue': return [...o.map.values()].some(v => this.eq(v, a[0], true)); case 'putIfAbsent': if (o.map.has(k)) return o.map.get(k); o.map.set(k, a[1]); o.ks.set(k, a[0]); return null; case 'remove': { const v = o.map.get(k) ?? null; o.map.delete(k); return v; } case 'size': return o.map.size; case 'isEmpty': return !o.map.size; case 'clear': o.map.clear(); return; case 'keySet': return { jt: 'HashSet', set: true, list: [...o.map.keys()].map(x => o.ks.get(x)) }; case 'values': return { jt: 'Collection', list: [...o.map.values()] }; case 'entrySet': return { jt: 'HashSet', set: true, list: [...o.map].map(([x, v]) => ({ jt: 'Entry', k: o.ks.get(x), v })) }; case 'forEach': for (const [x, v] of [...o.map]) yield* this.fn(a[0], [o.ks.get(x), v]); return; } }
      switch (o.jt) {
        case 'Entry': if (m === 'getKey') return o.k; if (m === 'getValue') return o.v; break;
        case 'Lambda': return yield* this.fn(o, a);
        case 'PrintStream': case 'PrintWriter': switch (m) { case 'println': yield* this.put(o, (a.length ? a[0] instanceof JArr && a[0].et === 'char' ? a[0].a.map(c => c.c).join('') : yield* S(a[0]) : '') + '\n', line, o.auto); return; case 'print': case 'write': case 'append': yield* this.put(o, yield* S(a[0]), line); return o.jt === 'PrintStream' ? undefined : o; case 'printf': case 'format': yield* this.put(o, yield* this.fmt(a[0], a.slice(1), line), line, o.auto); return o; case 'flush': if (o.pend !== undefined) yield* this.flush(o, line); return; case 'close': if (o.pend !== undefined) { try { yield* this.flush(o, line); } catch { } const k = this.sink(o); if (k.end) this.closeEnd(k.end); } return; case 'checkError': return false; } break;
        case 'BufferedWriter': case 'OutputStreamWriter': case 'DataOutputStream': case 'BufferedOutputStream': switch (m) { case 'write': case 'writeBytes': yield* this.put(o, a[0] instanceof JArr ? String.fromCharCode(...a[0].a) : typeof a[0] === 'number' ? String.fromCharCode(a[0]) : yield* S(a[0]), line, o.jt === 'DataOutputStream'); return; case 'writeUTF': yield* this.put(o, 'U' + a[0] + '\x01', line, true); return; case 'writeInt': case 'writeDouble': case 'writeBoolean': case 'writeChar': yield* this.put(o, 'N' + num(a[0]) + '\x01', line, true); return; case 'newLine': yield* this.put(o, '\n', line); return; case 'flush': yield* this.flush(o, line); return; case 'close': yield* this.flush(o, line); this.closeEnd(this.sink(o).end); return; } break;
        case 'DataInputStream': if (/^read/.test(m)) { const e = this.root(o).end; yield { wait: () => e.buf.includes('\x01') || e.eof, why: m + '() on a socket' }; const i = e.buf.indexOf('\x01'); if (i < 0) this.thr('EOFException', null, line); const t = e.buf.slice(1, i); e.buf = e.buf.slice(i + 1); return m === 'readUTF' ? t : m === 'readDouble' ? new D(+t) : m === 'readBoolean' ? t === '1' : +t; } if (m === 'close') { this.closeEnd(this.root(o).end); return; } break;
        case 'SIn': if (m === 'read') { const e = o.end; yield { wait: () => e.buf.length || e.eof || e.closed, why: 'read() on a socket' }; if (!e.buf.length) return -1; if (!a.length) { const c = e.buf.charCodeAt(0); e.buf = e.buf.slice(1); return c; } const n = Math.min(a[0].a.length, e.buf.length); for (let i = 0; i < n; i++) a[0].a[i] = e.buf.charCodeAt(i); e.buf = e.buf.slice(n); return n; } if (m === 'close') { this.closeEnd(o.end); return; } break;
        case 'SOut': if (m === 'write') { if (netSend(o.end, a[0] instanceof JArr ? String.fromCharCode(...(a.length > 1 ? a[0].a.slice(a[1], a[1] + a[2]) : a[0].a)) : String.fromCharCode(a[0])) < 0) this.thr('SocketException', 'Broken pipe', line); return; } if (m === 'flush') return; if (m === 'close') { this.closeEnd(o.end); return; } break;
        case 'BufferedReader': case 'InputStreamReader': case 'Scanner': {
          if (m === 'readLine') return yield* this.line(o, line); if (m === 'close') { const s = this.root(o); if (s.end) this.closeEnd(s.end); return; } if (m === 'ready') { const s = this.root(o); return s.end ? !!s.end.buf : !!p.stdin; }
          if (m === 'nextLine') { if (o.rest != null) { const r = o.rest; o.rest = null; return r; } const r = yield* this.line(o, line); if (r == null) this.thr('NoSuchElementException', 'No line found', line); return r; }
          if (m === 'hasNextLine') { if (o.rest != null) return true; const r = yield* this.line(o, line); if (r == null) return false; o.rest = r; return true; }
          if (/^next/.test(m)) { let s = o.rest; while (s == null || !s.trim()) { s = yield* this.line(o, line); if (s == null) this.thr('NoSuchElementException', null, line); } const w = /^\s*(\S+)/.exec(s); o.rest = s.slice(w[0].length); if (m === 'next') return w[1]; if (m === 'nextInt') { if (!/^[+-]?\d+$/.test(w[1])) { o.rest = s; this.thr('InputMismatchException', `For input string: "${w[1]}"`, line); } return +w[1]; } if (m === 'nextDouble') { if (Number.isNaN(+w[1])) { o.rest = s; this.thr('InputMismatchException', `For input string: "${w[1]}"`, line); } return new D(+w[1]); } }
          if (/^hasNext/.test(m)) { let s = o.rest; while (s == null || !s.trim()) { s = yield* this.line(o, line); if (s == null) return false; } o.rest = s; const w = s.trim().split(/\s/)[0]; return m === 'hasNextInt' ? /^[+-]?\d+$/.test(w) : m === 'hasNextDouble' ? !Number.isNaN(+w) : true; } break;
        }
        case 'ServerSocket': switch (m) {
          case 'accept': { const l = o.l; if (!l || l.closed) this.thr('SocketException', 'Socket closed', line); p.note('accept'); const to = yield { wait: () => l.q.length || l.closed, ms: o.to || null, why: 'accept()' }; if (!l.q.length) this.thr(l.closed ? 'SocketException' : 'SocketTimeoutException', l.closed ? 'Socket closed' : 'Accept timed out', line); return { jt: 'Socket', end: l.q.shift() }; }
          case 'close': o.l?.release(); return; case 'getLocalPort': return o.l.port; case 'isClosed': return !o.l || o.l.closed; case 'setSoTimeout': o.to = a[0]; return; case 'setReuseAddress': return; case 'bind': { const l = netListen(p, a[0].port); if (!l) this.thr('BindException', 'Address already in use', line); o.l = l; return; }
        } break;
        case 'Socket': switch (m) {
          case 'getInputStream': if (!o.end) this.thr('SocketException', 'Socket is not connected', line); if (o.end.closed) this.thr('SocketException', 'Socket is closed', line); return { jt: 'SIn', end: o.end, sock: o }; case 'getOutputStream': if (!o.end) this.thr('SocketException', 'Socket is not connected', line); if (o.end.closed) this.thr('SocketException', 'Socket is closed', line); return { jt: 'SOut', end: o.end };
          case 'close': this.closeEnd(o.end); return; case 'shutdownOutput': o.end.peer.eof = true; return; case 'isClosed': return !!o.end?.closed; case 'isConnected': return !!o.end; case 'getPort': return o.end.rport; case 'getLocalPort': return o.end.port; case 'getInetAddress': return { jt: 'InetAddress', host: '127.0.0.1' }; case 'getRemoteSocketAddress': return { jt: 'SockAddr', port: o.end.rport }; case 'setSoTimeout': o.to = a[0]; return; case 'connect': this.conn(o, a[0].host, a[0].port, line); return; case 'setTcpNoDelay': case 'setKeepAlive': return;
        } break;
        case 'InetAddress': if (m === 'getHostAddress') return o.host === 'localhost' ? '127.0.0.1' : o.host; if (m === 'getHostName') return 'localhost'; if (m === 'toString') return yield* S(o); if (m === 'equals') return o.host === a[0]?.host; break;
        case 'SockAddr': if (m === 'toString') return yield* S(o); break;
        case 'DatagramSocket': switch (m) {
          case 'send': { const k = a[0]; if (o.u.closed) this.thr('SocketException', 'Socket is closed', line); if (k.port == null) this.thr('IllegalArgumentException', 'Address not set', line); udpSend(p, o.u, k.host, k.port, String.fromCharCode(...k.buf.a.slice(0, k.len))); return; }
          case 'receive': { const u = o.u, k = a[0]; yield { wait: () => u.q.length || u.closed, ms: o.to || null, why: 'receive()' }; if (u.closed) this.thr('SocketException', 'Socket closed', line); if (!u.q.length) this.thr('SocketTimeoutException', 'Receive timed out', line); const d = u.q.shift(), s = d.data.slice(0, k.buf.a.length); for (let i = 0; i < s.length; i++) k.buf.a[i] = s.charCodeAt(i); k.len = s.length; k.host = d.host; k.port = d.port; return; }
          case 'close': o.u.release(); return; case 'setSoTimeout': o.to = a[0]; return; case 'getLocalPort': return o.u.port; case 'isClosed': return o.u.closed; case 'setBroadcast': return;
        } break;
        case 'DatagramPacket': switch (m) { case 'getData': return o.buf; case 'getLength': return o.len; case 'getAddress': return { jt: 'InetAddress', host: o.host }; case 'getPort': return o.port; case 'setLength': o.len = a[0]; return; case 'setData': o.buf = a[0]; o.len = a[0].a.length; return; case 'setPort': o.port = a[0]; return; case 'setAddress': o.host = a[0].host; return; case 'getOffset': return 0; } break;
        case 'Executor': if (m === 'execute' || m === 'submit') { const J = this; p.note('Thread'); p.spawn((function* () { if (o.act >= o.n) yield { wait: () => o.act < o.n, why: 'pool' }; o.act++; try { yield* J.fn(a[0], []); } finally { o.act--; } })(), 'pool-1-thread-' + (o.c = (o.c || 0) + 1)); return null; } if (/shutdown/.test(m)) return; if (m === 'awaitTermination') { yield { wait: () => o.act === 0, why: 'pool' }; return true; } break;
        case 'Registry': return yield* this.registry(o, m, a, line);
        case 'ORB': switch (m) { case 'resolve_initial_references': return { jt: 'POA' }; case 'object_to_string': { const k = 'IOR:' + (0x1000 + p.net.ior.size).toString(16).padStart(8, '0') + '000000' + [...a[0].t.o.cls.name].map(c => c.charCodeAt(0).toString(16)).join(''); p.net.ior.set(k, a[0].t); return k; } case 'string_to_object': { const t = p.net.ior.get(a[0]?.trim()); if (!t) this.thr('INV_OBJREF', 'bad IOR', line); return this.stub(t); } case 'run': p.note('orb.run'); p.net.ev('listen', p.name, '', 'orb.run(): waiting for requests'); p.exported = true; yield { wait: () => o.down, why: 'orb.run()' }; return; case 'shutdown': case 'destroy': o.down = true; return; } break;
        case 'POA': switch (m) { case 'the_POAManager': return { jt: 'POAManager' }; case 'servant_to_reference': return this.stub({ o: a[0], vm: this, p, kind: 'corba' }); case 'activate_object': return new JArr('byte', [1]); } break; case 'POAManager': if (m === 'activate') { p.note('activate'); return; } break;
        case 'Path': if (m === 'toString') return o.s; break; case 'Class': if (/getSimpleName|getName/.test(m)) return o.n || 'Class'; break;
      }
      if (m === 'equals') return o === a[0]; if (m === 'toString') return yield* S(o); if (m === 'hashCode') return 31;
      throw new Fatal(`cannot find symbol: method ${m}() in class ${o.jt || this.tn(o)}`, line);
    }
  }

  /* ==================== C ==================== */
  const CCONST = { __proto__: null, AF_INET: 2, PF_INET: 2, AF_UNIX: 1, SOCK_STREAM: 1, SOCK_DGRAM: 2, IPPROTO_TCP: 6, IPPROTO_UDP: 17, INADDR_ANY: 0, INADDR_LOOPBACK: 0x7f000001, SOL_SOCKET: 1, SO_REUSEADDR: 2, SO_RCVTIMEO: 20, SO_BROADCAST: 6, SOMAXCONN: 128, INADDR_NONE: -1, NULL: 0, EXIT_SUCCESS: 0, EXIT_FAILURE: 1, INT_MIN: -2147483648, INT_MAX: 2147483647, MSG_PEEK: 2, MSG_OOB: 1, SHUT_RD: 0, SHUT_WR: 1, SHUT_RDWR: 2, SIGCHLD: 17, SIGPIPE: 13, SIG_IGN: 1, BUFSIZ: 8192, EOF: -1, TRUE: 1, FALSE: 0, true: 1, false: 0, STDIN_FILENO: 0, RPC_SUCCESS: 0, EAGAIN: 11, EWOULDBLOCK: 11, INET_ADDRSTRLEN: 16 };
  const HDR = { __proto__: null, socket: 'sys/socket.h', printf: 'stdio.h', perror: 'stdio.h', fgets: 'stdio.h', scanf: 'stdio.h', sprintf: 'stdio.h', snprintf: 'stdio.h', strlen: 'string.h', strcmp: 'string.h', strcpy: 'string.h', strcat: 'string.h', memset: 'string.h', strncmp: 'string.h', atoi: 'stdlib.h', atof: 'stdlib.h', exit: 'stdlib.h', malloc: 'stdlib.h', free: 'stdlib.h', pthread_create: 'pthread.h', htons: 'arpa/inet.h', inet_addr: 'arpa/inet.h' };
  const HALT = { __proto__: null, 'sys/socket.h': ['netinet/in.h', 'arpa/inet.h', 'netdb.h'], 'arpa/inet.h': ['netinet/in.h'] };
  const SOCKADDR = { __proto__: null, sockaddr_in: [['sin_family', 'int'], ['sin_port', 'int'], ['sin_addr', 'in_addr'], ['sin_zero', 'char']], in_addr: [['s_addr', 'int']], sockaddr: [['sa_family', 'int'], ['sa_data', 'char']], timeval: [['tv_sec', 'int'], ['tv_usec', 'int']], svc_req: [['rq_prog', 'int'], ['rq_vers', 'int'], ['rq_proc', 'int']] };
  const bswap = n => ((n & 255) << 8) | ((n >> 8) & 255);
  class CProg {
    constructor(files, opt = {}) {
      this.u = { funcs: Object.create(null), globals: [], structs: Object.create(null), protos: Object.create(null), defs: Object.create(null), includes: [] }; this.x = opt.x ? parseX(opt.x.src, opt.x.name) : null; this.opt = opt;
      const types = ['sockaddr_in', ...(this.x ? Object.keys(this.x.structs) : [])];
      for (const f of files) { const a = L.parseC(f.src, f.name, types); for (const k in a.funcs) { if (this.u.funcs[k]) throw new CE(`multiple definition of '${k}'`, a.funcs[k].line, f.name); this.u.funcs[k] = a.funcs[k]; a.funcs[k].file = f.name; } this.u.globals.push(...a.globals); Object.assign(this.u.structs, a.structs); Object.assign(this.u.protos, a.protos); this.u.includes.push(...a.includes); Object.assign(this.u.defs, a.defs); }
      if (this.x) { for (const n in this.x.structs) this.u.structs[n] = this.x.structs[n]; const h = this.x.file.replace('.x', '.h'); for (const f of files) { const inc = L.parseC(f.src, f.name, types).includes; if (!inc.includes(h)) throw new CE(`rpcgen generated "${h}": this file must contain #include "${h}"`, 1, f.name); } }
      this.check(files[0].name);
    }
    check() {
      const u = this.u, warn = this.warn = []; const inc = u.includes; const hasH = h => inc.includes(h) || (HALT[h] || []).some(x => inc.includes(x)) || (this.x && ['stdio.h'].includes(h));
      const known = n => u.funcs[n] || u.protos[n] || CLIB[n] || this.rpcName(n); const err = (m, l, f) => { throw new CE(m, l, f); };
      for (const fn of Object.values(u.funcs)) {
        const file = fn.file; let env = [new Set(fn.ps.map(p => p.id))]; const globals = new Set(u.globals.flatMap(g => g.ds.map(d => d.id)));
        const has = v => env.some(s => s.has(v)) || globals.has(v) || v in CCONST || ['stdin', 'stdout', 'stderr', 'errno'].includes(v) || u.funcs[v] || u.protos[v] || CLIB[v] || (this.x && this.x.consts[v] !== undefined);
        const E = e => { if (!e || typeof e !== 'object') return; if (e.k === 'name') { if (!has(e.v)) err(`'${e.v}' undeclared (first use in this function)`, e.line, file); return; } if (e.k === 'call') { if (!known(e.f)) err(`implicit declaration of function '${e.f}'` + (e.f === 'fork' ? ' (fork() cannot run in this simulator: use pthread_create)' : ''), e.line, file); if (!u.funcs[e.f] && HDR[e.f] && !hasH(HDR[e.f])) err(`implicit declaration of function '${e.f}': add #include <${HDR[e.f]}>`, e.line, file); const f = u.funcs[e.f]; if (f && f.ps.length !== e.args.length) err(`too ${f.ps.length > e.args.length ? 'few' : 'many'} arguments to function '${e.f}'`, e.line, file); } for (const k of ['a', 'b', 'c', 'i', 'o', 'init']) if (e[k] && typeof e[k] === 'object') E(e[k]); (e.args || []).forEach(E); (e.els || []).forEach(x => E(x.v && x.f ? x.v : x)); };
        const S = s => { if (!s) return; switch (s.k) { case 'block': env.push(new Set()); s.b.forEach(S); env.pop(); break; case 'decl': s.ds.forEach(d => { d.dims.forEach(E); E(d.init); if (env[env.length - 1].has(d.id)) err(`redeclaration of '${d.id}'`, d.line, file); env[env.length - 1].add(d.id); }); break; case 'expr': E(s.e); break; case 'if': E(s.c); if (s.c.k === 'assign') warn.push({ line: s.line, file, msg: "'=' inside if(): did you mean '=='?" }); S(s.a); S(s.b); break; case 'while': case 'do': E(s.c); S(s.b); break; case 'for': env.push(new Set()); S(s.i); E(s.c); s.u.forEach(E); S(s.b); env.pop(); break; case 'return': E(s.e); break; case 'switch': E(s.e); env.push(new Set()); s.cases.forEach(c => c.body.forEach(S)); env.pop(); break; } };
        S(fn.b);
      }
    }
    rpcName(n) { if (!this.x) return null; for (const p of this.x.progs) for (const v of p.vers) for (const q of v.procs) { const b = q.name.toLowerCase() + '_' + v.num; if (n === b) return { p, v, q, side: 'client' }; if (n === b + '_svc') return { p, v, q, side: 'svc' }; } return null; }
    start(proc, args = []) {
      proc.cmode = true; const ex = new CExec(this, proc); proc.vm = ex;
      if (this.opt.rpcServer) { const g = ex.rpcServe(); proc.spawn(g, 'main'); return ex; }
      const m = this.u.funcs.main; if (!m) throw new CE("undefined reference to 'main'", 1, ''); proc.spawn(ex.boot(m, args), 'main'); return ex;
    }
  }
  class CExec {
    constructor(prog, proc) { this.g = prog; this.p = proc; this.gl = new Map(); this.fd = {}; this.nfd = 3; this.stat = new Map(); }
    bad(m, line) { throw new Fatal(m, line, this.file); }
    *globals() { const fr = { vars: this.gl, up: null }; for (const g of this.g.u.globals) yield* this.decl(g, fr); }
    *boot(m, args) { yield* this.globals(); const av = ['./' + this.p.name, ...args]; const a = m.ps.length ? [av.length, new Ptr(av.map(mkstr).concat([0]), 0)] : []; const r = yield* this.invoke(m, a); throw new Exit(num(r ?? 0)); }
    *rpcServe() {
      yield* this.globals(); const x = this.g.x, N = this.p.net;
      for (const pr of x.progs) for (const v of pr.vers) { for (const q of v.procs) if (!this.g.u.funcs[q.name.toLowerCase() + '_' + v.num + '_svc']) { this.bad(`undefined reference to '${q.name.toLowerCase()}_${v.num}_svc' (the skeleton in ${x.file.replace('.x', '_svc.c')} calls it)`); } const k = pr.num + ':' + v.num; N.portmap.set(k, { ex: this, p: this.p, v }); this.p.owned.add({ release: () => N.portmap.delete(k) }); N.ev('listen', this.p.name, 'portmapper:111', `register (prog 0x${pr.num.toString(16)}, vers ${v.num})`); }
      yield { wait: () => false, why: 'svc_run(): waiting for RPC calls' };
    }
    sizeT(t) { if (t.ptr) return 8; const S = this.g.u.structs[t.name]; if (S) return S.reduce((a, f) => a + this.sizeT(f.type) * (f.n || 1), 0); if (SOCKADDR[t.name]) return 16; return { char: 1, double: 8 }[t.name] || 4; }
    *zero(t, dims, fr) {
      if (dims?.length) { const n = dims[0] == null ? 0 : num(yield* this.ev(dims[0], fr)); const a = []; for (let i = 0; i < n; i++) a.push(dims.length > 1 ? yield* this.zero(t, dims.slice(1), fr) : yield* this.zero(t, null, fr)); a.ct = t.name; return a; }
      if (t.ptr) return 0; if (this.g.u.structs[t.name]) { const f = {}; for (const q of this.g.u.structs[t.name]) f[q.id] = yield* this.zero(q.type, q.dims, fr); return new Struct(t.name, f); }
      if (SOCKADDR[t.name]) { const f = {}; for (const [k, ty] of SOCKADDR[t.name]) f[k] = k === 'sin_zero' || k === 'sa_data' ? Object.assign(Array(8).fill(0), { ct: 'char' }) : yield* this.zero({ name: ty, ptr: 0 }); return new Struct(t.name, f); } return t.name === 'double' ? new D(0) : 0;
    }
    co(v, t) { if (!t || t.ptr || v instanceof Struct) return v; if (t.name === 'double') return v instanceof D ? v : new D(num(v)); if (v instanceof D) return int32(Math.trunc(v.v)); if (t.name === 'char' && typeof v === 'number') return v & 255; return v; }
    copy(v) { if (v instanceof Struct) { const f = {}; for (const k in v.f) f[k] = this.copy(v.f[k]); return new Struct(v.n, f); } if (Array.isArray(v)) return Object.assign(v.map(x => this.copy(x)), { ct: v.ct }); return v; }
    *initTo(d, t, dims, fr) {
      if (dims.length) {
        if (d.k === 'str') { const s = [...d.v].map(c => c.charCodeAt(0)); s.push(0); const a = yield* this.zero(t, dims, fr); if (dims[0] == null) return Object.assign(s, { ct: 'char' }); if (s.length - 1 > a.length) this.bad('initializer-string for array of chars is too long', d.line); for (let i = 0; i < Math.min(a.length, s.length); i++) a[i] = s[i]; return a; }
        const a = yield* this.zero(t, dims[0] == null ? [{ k: 'num', v: d.els.length }, ...dims.slice(1)] : dims, fr); for (let i = 0; i < d.els.length; i++) a[i] = dims.length > 1 ? yield* this.initTo(d.els[i], t, dims.slice(1), fr) : d.els[i].k === 'init' ? yield* this.initTo(d.els[i], t, [], fr) : this.co(yield* this.ev(d.els[i], fr), t); return a;
      }
      if (d.k === 'init') { const z = yield* this.zero(t, null, fr); if (z instanceof Struct) { const ks = Object.keys(z.f); let i = 0; for (const e of d.els) { const k = e.f || ks[i++]; const v = e.f ? e.v : e; if (k in z.f) z.f[k] = v.k === 'init' ? z.f[k] : this.copy(yield* this.ev(v, fr)); } } else if (d.els.length) return this.co(yield* this.ev(d.els[0], fr), t); return z; }
      const v = yield* this.ev(d, fr); if (t.ptr && v instanceof D) this.bad('incompatible types when initializing a pointer', d.line); return this.co(this.copy(v), t);
    }
    *decl(s, fr) { for (const d of s.ds) { if (d.type.stat) { let b = this.stat.get(d); if (!b) { b = { v: d.init ? yield* this.initTo(d.init, d.type, d.dims, fr) : yield* this.zero(d.type, d.dims, fr), t: d.type }; this.stat.set(d, b); } fr.vars.set(d.id, b); } else fr.vars.set(d.id, { v: d.init ? yield* this.initTo(d.init, d.type, d.dims, fr) : yield* this.zero(d.type, d.dims, fr), t: d.type }); } }
    *invoke(f, args) { const pf = this.file; this.file = f.file; const fr = { vars: new Map(), up: { vars: this.gl, up: null } }; f.ps.forEach((p, i) => fr.vars.set(p.id, { v: this.co(this.copy(args[i]), p.type), t: p.type })); const r = yield* this.ex(f.b, fr); this.file = pf; return r instanceof Ret ? this.co(r.v, f.ret) : undefined; }
    tf(v) { return v instanceof Ptr ? true : num(v) !== 0; }
    *ex(s, fr) {
      yield;
      switch (s.k) {
        case 'block': { const f = { vars: new Map(), up: fr }; for (const x of s.b) { const r = yield* this.ex(x, f); if (r) return r; } return; } case 'expr': yield* this.ev(s.e, fr); return; case 'decl': yield* this.decl(s, fr); return; case 'empty': return;
        case 'if': if (this.tf(yield* this.ev(s.c, fr))) return yield* this.ex(s.a, fr); else if (s.b) return yield* this.ex(s.b, fr); return;
        case 'while': while (this.tf(yield* this.ev(s.c, fr))) { const r = yield* this.ex(s.b, fr); if (r === BRK) break; if (r && r !== CNT) return r; } return;
        case 'do': do { const r = yield* this.ex(s.b, fr); if (r === BRK) break; if (r && r !== CNT) return r; } while (this.tf(yield* this.ev(s.c, fr))); return;
        case 'for': { const f = { vars: new Map(), up: fr }; if (s.i) yield* this.ex(s.i, f); while (!s.c || this.tf(yield* this.ev(s.c, f))) { const r = yield* this.ex(s.b, f); if (r === BRK) break; if (r && r !== CNT) return r; for (const u of s.u) yield* this.ev(u, f); } return; }
        case 'return': return new Ret(s.e ? yield* this.ev(s.e, fr) : 0); case 'break': return BRK; case 'continue': return CNT;
        case 'switch': { const v = num(yield* this.ev(s.e, fr)); let h = -1; for (let i = 0; i < s.cases.length && h < 0; i++) for (const e of s.cases[i].vals) if (num(yield* this.ev(e, fr)) === v) { h = i; break; } if (h < 0) h = s.cases.findIndex(c => c.def); if (h < 0) return; const f = { vars: new Map(), up: fr }; for (let i = h; i < s.cases.length; i++) for (const x of s.cases[i].body) { const r = yield* this.ex(x, f); if (r === BRK) return; if (r) return r; } return; }
      } this.bad('unsupported statement', s.line);
    }
    look(fr, id) { for (let f = fr; f; f = f.up) { const b = f.vars.get(id); if (b) return b; } return null; }
    decay(v) { return Array.isArray(v) ? new Ptr(v, 0, v.ct) : v; }
    *lv(e, fr) { // → Ptr to the storage
      switch (e.k) {
        case 'name': { const b = this.look(fr, e.v); if (!b) this.bad(`'${e.v}' is not a variable`, e.line); const p = new Ptr(b, 'v'); p.ty = b.t; return p; }
        case 'deref': { const p = yield* this.ev(e.a, fr); if (!(p instanceof Ptr)) this.bad('Segmentation fault: dereferencing a NULL or invalid pointer', e.line); return p; }
        case 'index': { const a = yield* this.ev(e.a, fr), i = num(yield* this.ev(e.i, fr)); if (!(a instanceof Ptr)) this.bad('Segmentation fault: indexing a NULL pointer', e.line); const j = a.i + i; if (Array.isArray(a.o) && (j < 0 || j > a.o.length)) this.bad(`Segmentation fault: index ${i} is outside the array`, e.line); return new Ptr(a.o, j, a.t); }
        case 'field': { const o = yield* this.ev(e.o, fr, true); if (!(o instanceof Struct)) this.bad(`request for member '${e.m}' in something not a structure` + (o instanceof Ptr ? " (it is a pointer: use '->')" : ''), e.line); if (!(e.m in o.f)) this.bad(`'struct ${o.n}' has no member named '${e.m}'`, e.line); return new Ptr(o.f, e.m); }
        case 'arrow': { const p = yield* this.ev(e.o, fr); if (p === 0) this.bad('Segmentation fault: the pointer is NULL', e.line); if (!(p instanceof Ptr)) this.bad(`invalid type argument of '->'` + (p instanceof Struct ? " (it is a structure: use '.')" : ''), e.line); const s = p.get(); if (!(s instanceof Struct)) this.bad("'->' used on a pointer that does not point to a structure", e.line); if (!(e.m in s.f)) this.bad(`'struct ${s.n}' has no member named '${e.m}'`, e.line); return new Ptr(s.f, e.m); }
        case 'cast': return yield* this.lv(e.a, fr); case 'compound': return new Ptr({ v: yield* this.initTo(e.init, e.ty, [], fr) }, 'v');
      } this.bad('lvalue required', e.line);
    }
    *ev(e, fr, raw) {
      switch (e.k) {
        case 'num': return e.dbl ? new D(e.v) : e.v; case 'chr': return e.v.charCodeAt(0); case 'str': return mkstr(e.v);
        case 'name': { const b = this.look(fr, e.v); if (b) return raw ? b.v : this.decay(b.v); if (e.v in CCONST) return CCONST[e.v]; if (this.g.x && e.v in this.g.x.consts) return this.g.x.consts[e.v]; if (e.v === 'stdin' || e.v === 'stdout' || e.v === 'stderr') return { FILE: e.v }; if (e.v === 'errno') return 0; const f = this.g.u.funcs[e.v]; if (f) return { fn: f }; return 0; }
        case 'index': case 'field': case 'arrow': case 'deref': { const p = yield* this.lv(e, fr); const v = p.get(); if (v === undefined) return 0; return raw ? v : this.decay(v); }
        case 'addr': { if (e.a.k === 'name' && this.g.u.funcs[e.a.v]) return { fn: this.g.u.funcs[e.a.v] }; const p = yield* this.lv(e.a, fr); const v = p.get(); return Array.isArray(v) ? new Ptr(v, 0, v.ct) : p; }
        case 'un': { const v = yield* this.ev(e.a, fr); if (e.op === '!') return this.tf(v) ? 0 : 1; if (e.op === '-') return v instanceof D ? new D(-v.v) : int32(-v); if (e.op === '~') return ~v; return v; }
        case 'bin': { if (e.op === '&&') return this.tf(yield* this.ev(e.a, fr)) && this.tf(yield* this.ev(e.b, fr)) ? 1 : 0; if (e.op === '||') return this.tf(yield* this.ev(e.a, fr)) || this.tf(yield* this.ev(e.b, fr)) ? 1 : 0; return this.bin(e.op, yield* this.ev(e.a, fr), yield* this.ev(e.b, fr), e.line); }
        case 'tern': return this.tf(yield* this.ev(e.c, fr)) ? yield* this.ev(e.a, fr) : yield* this.ev(e.b, fr); case 'comma': yield* this.ev(e.a, fr); return yield* this.ev(e.b, fr);
        case 'cast': { const v = yield* this.ev(e.a, fr); if (e.ty.ptr) return v; return e.ty.name === 'void' ? v : v instanceof Ptr ? v : this.co(v, e.ty); } case 'compound': return yield* this.initTo(e.init, e.ty, [], fr);
        case 'sizeof': if (e.ty) return this.sizeT(e.ty); { if (e.a.k === 'deref') { const b = e.a.a.k === 'name' && this.look(fr, e.a.a.v); return b?.t ? this.sizeT({ ...b.t, ptr: b.t.ptr - 1 }) : 4; } const v = yield* this.ev(e.a, fr, true); const b = e.a.k === 'name' ? this.look(fr, e.a.v) : null; if (Array.isArray(v)) return v.length * this.sizeT({ name: v.ct || 'int', ptr: 0 }); if (b?.t) return this.sizeT(b.t); return v instanceof Struct ? this.sizeT({ name: v.n, ptr: 0 }) : v instanceof Ptr ? 8 : 4; }
        case 'assign': { const p = yield* this.lv(e.a, fr); let v = yield* this.ev(e.b, fr); const o = p.get(); if (Array.isArray(o)) this.bad('assignment to expression with array type (copy text with strcpy)', e.line); if (e.op !== '=') v = this.bin(e.op.slice(0, -1), o, v, e.line); const t = p.ty || (o instanceof D ? { name: 'double', ptr: 0 } : p.t === 'char' || p.o?.ct === 'char' ? { name: 'char', ptr: 0 } : typeof o === 'number' && v instanceof D ? { name: 'int', ptr: 0 } : null); v = this.co(this.copy(v), t); p.set(v); return v; }
        case 'pre': case 'post': { const p = yield* this.lv(e.a, fr), o = p.get(), n = this.bin(e.op[0], o, 1, e.line); p.set(n); return e.k === 'pre' ? n : o; }
        case 'call': { const a = []; const f = this.g.u.funcs[e.f]; for (const x of e.args) a.push(yield* this.ev(x, fr)); if (f) return yield* this.invoke(f, a); const r = this.g.rpcName(e.f); if (r) return yield* this.rpcCall(r, a, e.line); this.p.note(e.f); const h = CLIB[e.f]; if (!h) this.bad(`undefined reference to '${e.f}'`, e.line); this.ln = e.line; const v = h.call(this, a, e.line); return v && typeof v.next === 'function' ? yield* v : v ?? 0; }
        case 'init': this.bad('expected expression before {', e.line);
      } this.bad('unsupported expression ' + e.k, e.line);
    }
    bin(op, a, b, line) {
      if (a instanceof Ptr || b instanceof Ptr) { if (op === '==' || op === '!=') { const s = a instanceof Ptr && b instanceof Ptr && a.o === b.o && a.i === b.i; return (op === '==' ? s : !s) ? 1 : 0; } if (a instanceof Ptr && b instanceof Ptr && op === '-') return a.i - b.i; const [p, n] = a instanceof Ptr ? [a, num(b)] : [b, num(a)]; if (op === '+') return new Ptr(p.o, p.i + n, p.t); if (op === '-') return new Ptr(p.o, p.i - n, p.t); this.bad(`invalid operands to binary ${op}`, line); }
      if (a instanceof Struct || b instanceof Struct) this.bad(`invalid operands to binary ${op}`, line); if (a && a.clnt !== undefined || b && b.clnt !== undefined) return (op === '==') ? (a === b ? 1 : 0) : (a === b ? 0 : 1);
      const d = a instanceof D || b instanceof D, x = num(a), y = num(b); switch (op) { case '==': return +(x === y); case '!=': return +(x !== y); case '<': return +(x < y); case '>': return +(x > y); case '<=': return +(x <= y); case '>=': return +(x >= y); }
      if (d) { const r = { '+': x + y, '-': x - y, '*': x * y, '/': x / y }[op]; if (r === undefined) this.bad(`invalid operands to binary ${op} (double)`, line); return new D(r); }
      switch (op) { case '+': return int32(x + y); case '-': return int32(x - y); case '*': return Math.imul(x, y); case '/': if (!y) this.bad('Floating point exception (core dumped): integer division by zero', line); return int32(x / y); case '%': if (!y) this.bad('Floating point exception (core dumped): modulo by zero', line); return x % y; case '<<': return x << y; case '>>': return x >> y; case '&': return x & y; case '|': return x | y; case '^': return x ^ y; }
    }
    *rpcCall({ p, v, q, side }, a, line) {
      if (side === 'svc') this.bad(`undefined reference to '${q.name.toLowerCase()}_${v.num}_svc'`, line); const [arg, c] = a; if (!c || c.clnt === undefined) this.bad(`Segmentation fault: ${q.name.toLowerCase()}_${v.num}() needs a valid CLIENT * as second argument`, line); if (q.arg !== 'void' && !(arg instanceof Ptr)) this.bad('Segmentation fault: pass the address of the argument (&args)', line);
      const N = this.p.net, t = N.portmap.get(p.num + ':' + v.num); if (!t || t.p.exit != null) { N.ev('lost', this.p.name, 'server', 'RPC request'); c.err = 'RPC: Timed out'; return 0; } const A = q.arg === 'void' ? 0 : this.copy(arg.get()); const sh = A instanceof Struct ? Object.values(A.f).map(x => x instanceof D ? x.v : x).join(', ') : q.arg === 'void' ? '' : A instanceof Ptr ? cstr(A) : num(A);
      N.ev('data', this.p.name, t.p.name, `RPC request proc ${q.num} ${q.name}(${sh}) [XDR]`); this.p.note('rpc'); let done = false, r; const f = t.ex.g.u.funcs[q.name.toLowerCase() + '_' + v.num + '_svc'];
      t.p.spawn((function* () { r = yield* t.ex.invoke(f, [q.arg === 'void' ? 0 : new Ptr({ v: A }, 'v'), new Ptr({ v: new Struct('svc_req', { rq_prog: p.num, rq_vers: v.num, rq_proc: q.num }) }, 'v')]); done = true; })(), 'svc');
      yield { wait: () => done || t.p.exit != null, ms: 25000, why: 'RPC reply' }; if (!done) { c.err = 'RPC: Timed out'; return 0; } if (!(r instanceof Ptr)) { c.err = 'RPC: Unable to receive'; return 0; } const val = this.copy(r.get()); N.ev('data', t.p.name, this.p.name, 'RPC reply ' + (val instanceof Ptr ? cstr(val) : val instanceof D ? val.v : val instanceof Struct ? '{struct}' : val)); return new Ptr({ v: val }, 'v');
    }
    sock(fd, line) { const s = this.fd[num(fd)]; return s && !s.dead ? s : null; }
    addr(p) { const s = p instanceof Ptr ? p.get() : null; return s instanceof Struct ? s : null; }
    errno(m) { this.er = m; return -1; }
  }
  const wr = (p, s, max) => { const a = [...s].map(c => c.charCodeAt(0)); for (let i = 0; i < Math.min(a.length, max ?? 1e9); i++) p.o[p.i + i] = a[i]; return Math.min(a.length, max ?? 1e9); };
  const rd = (p, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(p.o[p.i + i] ?? 0); return s; };
  const ipStr = n => n === 0 ? '0.0.0.0' : (typeof n === 'string' ? n : n === 0x7f000001 || n === 0x0100007f ? '127.0.0.1' : [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255].join('.'));
  const ipNum = s => { const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s); return m ? (+m[1] | (+m[2] << 8) | (+m[3] << 16) | (+m[4] << 24)) : -1; };
  function scan(src, fmt, args) { // sscanf subset
    let i = 0, n = 0, k = 0; const sp = () => { while (/\s/.test(src[i] || '')) i++; };
    for (let j = 0; j < fmt.length; j++) {
      const c = fmt[j]; if (/\s/.test(c)) { sp(); continue; } if (c !== '%') { if (src[i] !== c) return [n, i]; i++; continue; }
      const m = /^%(\*)?(\d+)?(?:l|h)?(d|i|f|g|lf|s|c|u|\[\^?\]?[^\]]*\])/.exec(fmt.slice(j)); if (!m) return [n, i]; j += m[0].length - 1; let r, t = m[3]; if (t !== 'c' && t[0] !== '[') sp(); const s = src.slice(i);
      if (t === 'd' || t === 'i' || t === 'u') r = /^[+-]?\d+/.exec(s); else if (t === 'f' || t === 'g') r = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s); else if (t === 's') r = /^\S+/.exec(s); else if (t === 'c') r = s ? [s[0]] : null; else r = new RegExp('^' + t.replace(/\\/g, '\\\\') + '+').exec(s);
      if (!r) return [n || (i >= src.length ? -1 : 0), i]; let x = r[0]; if (m[2]) x = x.slice(0, +m[2]); i += x.length; if (m[1]) continue; const p = args[k++]; if (!(p instanceof Ptr)) throw new Fatal('Segmentation fault: scanf needs the address of the variable (&x)'); if (t === 'd' || t === 'i' || t === 'u') p.set(int32(+x)); else if (t === 'f' || t === 'g') p.set(new D(+x)); else if (t === 'c') p.set(x.charCodeAt(0)); else { wr(p, x); p.o[p.i + x.length] = 0; } n++;
    } return [n, i];
  }
  const CLIB = { __proto__: null,
    printf([f, ...a]) { const s = format(cstr(f), a); this.p.print(s); return s.length; }, puts([s]) { this.p.print(cstr(s) + '\n'); return 1; }, putchar([c]) { this.p.print(String.fromCharCode(c)); return c; }, fprintf([f, m, ...a]) { const s = format(cstr(m), a); this.p.print(s, f.FILE === 'stderr'); return s.length; }, fflush() { return 0; }, perror([s]) { this.p.print(`${cstr(s)}: ${this.er || 'Success'}\n`, true); }, strerror() { return mkstr(this.er || 'Success'); }, fputs([s]) { this.p.print(cstr(s)); return 1; },
    sprintf([b, f, ...a]) { const s = format(cstr(f), a); wr(b, s); b.o[b.i + s.length] = 0; return s.length; }, snprintf([b, n, f, ...a]) { const s = format(cstr(f), a); const c = s.slice(0, Math.max(0, num(n) - 1)); wr(b, c); b.o[b.i + c.length] = 0; return s.length; },
    sscanf([s, f, ...a]) { return scan(cstr(s), cstr(f), a)[0]; }, *scanf([f, ...a]) { const p = this.p, F = cstr(f), need = (F.match(/%(?!\*|%)/g) || []).length; for (;;) { yield { wait: () => p.stdin.includes('\n') || p.stdinEof, why: 'stdin' }; const [n, i] = scan(p.stdin, F, a); if (n >= need || p.stdinEof || (n >= 0 && n < need && p.stdin.slice(i).trim())) { p.stdin = p.stdin.slice(i); return n; } const had = p.stdin.length; yield { wait: () => p.stdin.length > had || p.stdinEof, why: 'stdin' }; } },
    *fgets([b, n, f]) { const p = this.p; yield { wait: () => p.stdin.includes('\n') || p.stdinEof, why: 'stdin' }; if (!p.stdin) return 0; const i = p.stdin.indexOf('\n'); const s = (i < 0 ? p.stdin : p.stdin.slice(0, i + 1)).slice(0, num(n) - 1); p.stdin = p.stdin.slice(s.length); wr(b, s); b.o[b.i + s.length] = 0; return b; }, *getchar() { const p = this.p; yield { wait: () => p.stdin.length || p.stdinEof, why: 'stdin' }; if (!p.stdin) return -1; const c = p.stdin.charCodeAt(0); p.stdin = p.stdin.slice(1); return c; },
    strlen([s]) { return s ? cstr(s).length : this.bad('Segmentation fault: strlen(NULL)', this.ln); }, strcmp([a, b]) { const x = cstr(a), y = cstr(b); return x === y ? 0 : x < y ? -1 : 1; }, strncmp([a, b, n]) { const x = cstr(a).slice(0, n), y = cstr(b).slice(0, n); return x === y ? 0 : x < y ? -1 : 1; }, strcasecmp([a, b]) { const x = cstr(a).toLowerCase(), y = cstr(b).toLowerCase(); return x === y ? 0 : x < y ? -1 : 1; }, strcpy([d, s]) { const t = cstr(s); if (d.o.length && d.i + t.length + 1 > d.o.length && d.o.ct) this.bad('buffer overflow detected: the destination array is too small', this.ln); wr(d, t); d.o[d.i + t.length] = 0; return d; }, strncpy([d, s, n]) { const t = cstr(s).slice(0, n); wr(d, t); if (t.length < n) d.o[d.i + t.length] = 0; return d; }, strcat([d, s]) { const a = cstr(d), t = cstr(s); const q = new Ptr(d.o, d.i + a.length); wr(q, t); d.o[d.i + a.length + t.length] = 0; return d; },
    strchr([s, c]) { const i = cstr(s).indexOf(String.fromCharCode(num(c))); return i < 0 ? 0 : new Ptr(s.o, s.i + i, s.t); }, strstr([s, t]) { const i = cstr(s).indexOf(cstr(t)); return i < 0 ? 0 : new Ptr(s.o, s.i + i, s.t); }, strcspn([s, t]) { const a = cstr(s), b = cstr(t); let i = 0; while (i < a.length && !b.includes(a[i])) i++; return i; }, strtok([s, d]) { let q = s instanceof Ptr ? s : this.tok; if (!q) return 0; const D2 = cstr(d); let i = q.i; while (q.o[i] && D2.includes(String.fromCharCode(q.o[i]))) i++; if (!q.o[i]) { this.tok = null; return 0; } const st = i; while (q.o[i] && !D2.includes(String.fromCharCode(q.o[i]))) i++; if (q.o[i]) { q.o[i] = 0; this.tok = new Ptr(q.o, i + 1); } else this.tok = null; return new Ptr(q.o, st, 'char'); }, strdup([s]) { return mkstr(cstr(s)); },
    atoi([s]) { const m = /^\s*[+-]?\d+/.exec(cstr(s)); return m ? int32(+m[0]) : 0; }, atof([s]) { return new D(parseFloat(cstr(s)) || 0); }, strtod([s]) { return new D(parseFloat(cstr(s)) || 0); }, strtol([s]) { return parseInt(cstr(s)) || 0; }, abs([x]) { return Math.abs(x); }, toupper([c]) { return String.fromCharCode(c).toUpperCase().charCodeAt(0); }, tolower([c]) { return String.fromCharCode(c).toLowerCase().charCodeAt(0); }, isdigit([c]) { return +(c >= 48 && c <= 57); },
    memset([p, v, n]) { const o = p.get?.(); const z = x => { if (x instanceof Struct) for (const k in x.f) { if (x.f[k] instanceof Struct || Array.isArray(x.f[k])) z(x.f[k]); else x.f[k] = 0; } else if (Array.isArray(x)) x.fill(num(v)); }; if (o instanceof Struct || Array.isArray(o)) z(o); else if (Array.isArray(p.o)) for (let i = 0; i < num(n) && p.i + i < p.o.length; i++) p.o[p.i + i] = num(v); else p.set(p.get() instanceof D ? new D(0) : 0); return p; }, bzero([p, n]) { return CLIB.memset.call(this, [p, 0, n]); }, memcpy([d, s, n]) { const v = s.get(); if (v instanceof Struct) d.set(this.copy(v)); else if (Array.isArray(s.o)) for (let i = 0; i < num(n) && s.i + i < s.o.length; i++) d.o[d.i + i] = s.o[s.i + i]; else d.set(v); return d; },
    malloc([n]) { return new Ptr(Array(Math.max(1, Math.min(num(n), 65536))).fill(0), 0); }, calloc([n, s]) { return new Ptr(Array(Math.max(1, num(n) * num(s))).fill(0), 0); }, free() { }, exit([c]) { throw new Exit(num(c)); }, sleep: function* ([s]) { yield { wait: () => false, ms: num(s) * 1000, why: 'sleep' }; return 0; }, usleep: function* ([s]) { yield { wait: () => false, ms: num(s) / 1000, why: 'sleep' }; return 0; }, time() { return 1766200000; }, signal() { return 0; }, getpid() { return 4021; },
    htons([n]) { return bswap(num(n)); }, ntohs([n]) { return bswap(num(n)); }, htonl([n]) { return num(n) === 0x7f000001 ? 0x0100007f : num(n); }, ntohl([n]) { return num(n); }, inet_addr([s]) { return ipNum(cstr(s)); }, inet_ntoa([a]) { return mkstr(ipStr(a.f ? a.f.s_addr : a)); }, inet_pton([f, s, d]) { const n = ipNum(cstr(s)); if (n === -1) return 0; const v = d.get(); if (v instanceof Struct) v.f.s_addr = n; else d.set(n); return 1; }, inet_aton([s, d]) { const n = ipNum(cstr(s)); if (n === -1) return 0; d.get().f.s_addr = n; return 1; }, inet_ntop([f, a, b, n]) { const v = a.get(); const s = ipStr(v instanceof Struct ? v.f.s_addr : v); wr(b, s); b.o[b.i + s.length] = 0; return b; },
    socket([d, t, pr]) { if (num(d) !== 2) return this.errno('Address family not supported by protocol'); const fd = this.nfd++; this.fd[fd] = { t: num(t) === 1 ? 'tcp' : 'udp' }; return fd; }, setsockopt([fd, l, o, v]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); if (num(o) === 20) { const t = v.get(); s.to = t.f.tv_sec * 1000 + t.f.tv_usec / 1000; } return 0; },
    bind([fd, a]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); const A = this.addr(a); if (!A) return this.errno('Invalid argument'); const port = bswap(num(A.f.sin_port) & 65535); if (num(A.f.sin_family) !== 2) return this.errno('Address family not supported by protocol'); s.port = port; if (s.t === 'udp') { const u = udpOpen(this.p, port); if (!u) return this.errno('Address already in use'); s.u = u; } else if (this.p.net.tcp.has(port)) return this.errno('Address already in use'); return 0; },
    listen([fd, n]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); if (s.t !== 'tcp') return this.errno('Operation not supported'); const l = netListen(this.p, s.port ?? this.p.net.eph++, Math.max(1, num(n))); if (!l) return this.errno('Address already in use'); s.l = l; return 0; },
    *accept([fd, a, n]) { const s = this.sock(fd); if (!s?.l) return this.errno(s ? 'Invalid argument' : 'Bad file descriptor'); const l = s.l; yield { wait: () => l.q.length || l.closed, why: 'accept()' }; if (!l.q.length) return this.errno('Bad file descriptor'); const e = l.q.shift(), f = this.nfd++; this.fd[f] = { t: 'tcp', e }; const A = this.addr(a); if (A) { A.f.sin_family = 2; A.f.sin_port = bswap(e.rport); A.f.sin_addr.f.s_addr = 0x0100007f; } return f; },
    connect([fd, a]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); const A = this.addr(a); if (!A) return this.errno('Invalid argument'); const r = netConnect(this.p, ipStr(num(A.f.sin_addr.f.s_addr)), bswap(num(A.f.sin_port) & 65535)); if (r.e) return this.errno(r.e === 'host' ? 'Network is unreachable' : 'Connection refused'); s.e = r.end; return 0; },
    *recv([fd, b, n, o]) { if (num(fd) === 0) { const p = this.p; yield { wait: () => p.stdin.length || p.stdinEof, why: 'stdin' }; const s = p.stdin.slice(0, num(n)); p.stdin = p.stdin.slice(s.length); return wr(b, s); } const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); if (s.t === 'udp') return yield* CLIB.recvfrom.call(this, [fd, b, n, 0, 0, 0]); const e = s.e; if (!e) return this.errno('Transport endpoint is not connected'); yield { wait: () => e.buf.length || e.eof, ms: s.to || null, why: 'recv() on a socket' }; if (!e.buf.length) return e.eof ? 0 : this.errno('Resource temporarily unavailable'); const x = e.buf.slice(0, num(n)); if (num(o ?? 0) !== 2) e.buf = e.buf.slice(x.length); const v = b.get(); if (!Array.isArray(b.o) && typeof v === 'number') { b.set(x.charCodeAt(0)); return 1; } return wr(b, x); }, read([fd, b, n]) { return CLIB.recv.call(this, [fd, b, n, 0]); },
    send([fd, b, n]) { if (num(fd) === 1) { this.p.print(rd(b, num(n))); return num(n); } const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); if (!s.e) return this.errno('Transport endpoint is not connected'); const x = typeof b.get() === 'number' && !Array.isArray(b.o) ? String.fromCharCode(b.get()) : rd(b, num(n)); const r = netSend(s.e, x); return r < 0 ? this.errno('Broken pipe') : r; }, write([fd, b, n]) { return CLIB.send.call(this, [fd, b, n, 0]); },
    sendto([fd, b, n, o, a]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); if (!s.u) s.u = udpOpen(this.p, 0); const A = this.addr(a); if (!A) return this.errno('Destination address required'); const x = rd(b, num(n)); udpSend(this.p, s.u, ipStr(num(A.f.sin_addr.f.s_addr)), bswap(num(A.f.sin_port) & 65535), x); return x.length; }, *recvfrom([fd, b, n, o, a]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); if (!s.u) s.u = udpOpen(this.p, 0); const u = s.u; yield { wait: () => u.q.length || u.closed, ms: s.to || null, why: 'recvfrom()' }; if (!u.q.length) return this.errno('Resource temporarily unavailable'); const d = u.q.shift(); const A = this.addr(a); if (A) { A.f.sin_family = 2; A.f.sin_port = bswap(d.port); A.f.sin_addr.f.s_addr = 0x0100007f; } return wr(b, d.data.slice(0, num(n))); },
    close([fd]) { const s = this.sock(fd); if (!s) return this.errno('Bad file descriptor'); s.dead = true; if (s.e) netClose(s.e); s.l?.release(); s.u?.release(); return 0; }, shutdown([fd]) { const s = this.sock(fd); if (!s?.e) return this.errno('Transport endpoint is not connected'); s.e.peer.eof = true; return 0; },
    pthread_create([t, at, f, arg]) { if (!f?.fn) this.bad('pthread_create needs a function as third argument', this.ln); const J = this; const th = this.p.spawn((function* () { th.ret = yield* J.invoke(f.fn, f.fn.ps.length ? [arg] : []); })(), 'pthread'); const id = this.p.tid + 1000; (this.th ||= {})[id] = th; if (t instanceof Ptr) t.set(id); return 0; }, pthread_detach() { return 0; }, *pthread_join([t]) { const th = this.th?.[num(t)]; if (!th) return 3; yield { wait: () => th.done, why: 'pthread_join()' }; return 0; }, pthread_self() { return 1000; }, *pthread_exit() { this.p.cur.done = true; yield { wait: () => false }; }, pthread_mutex_init() { return 0; }, *pthread_mutex_lock([m]) { const b = m; const me = this.p.cur; if (b.get()) yield { wait: () => !b.get(), why: 'mutex' }; b.set(1); return 0; }, pthread_mutex_unlock([m]) { m.set(0); return 0; }, pthread_mutex_destroy() { return 0; },
    clnt_create([h, p, v, pr]) { const H = cstr(h), P = cstr(pr); this.ce = null; if (!hostOk(H)) { this.ce = 'RPC: Unknown host'; return 0; } if (P !== 'udp' && P !== 'tcp') { this.ce = 'RPC: Unknown protocol'; return 0; } const t = this.p.net.portmap.get(num(p) + ':' + num(v)); this.p.net.ev('data', this.p.name, 'portmapper:111', `port of (0x${num(p).toString(16)}, ${num(v)})?`); if (!t) { this.ce = 'RPC: Program not registered'; return 0; } return { clnt: 1 }; }, clnt_pcreateerror([s]) { this.p.print(`${cstr(s)}: ${this.ce || 'RPC: Success'}\n`, true); }, clnt_perror([c, s]) { this.p.print(`${cstr(s)}: ${c?.err || 'RPC: Success'}\n`, true); }, clnt_destroy() { return 0; }, clnt_control() { return 1; }
  };

  /* ---------- rpcgen .x files ---------- */
  function parseX(src, file) {
    const t = L.tokenize(src, file); let i = 0; const err = (m, l) => { throw new CE('rpcgen: ' + m, l ?? t[i].line, file); }; const is = v => t[i].v === v, need = v => { if (!is(v)) err(`expected '${v}'` + (v === ';' ? ` at the end of line ${t[i - 1].line}` : ` but found '${t[i].v}'`), v === ';' ? t[i - 1].line : undefined); i++; }, id = () => { if (t[i].t !== 'id') err(`name expected, found '${t[i].v}'`); return t[i++].v; }, n = () => { if (t[i].t !== 'num') err(`number expected, found '${t[i].v}'`); return t[i++].v; };
    const r = { file, structs: Object.create(null), progs: [], consts: Object.create(null) }; const PT = { __proto__: null, int: 1, double: 1, float: 1, long: 1, char: 1, bool: 1, string: 1, unsigned: 1, void: 1, hyper: 1 }; const type = w => { let x = id(); if (x === 'unsigned' && t[i].t === 'id' && PT[t[i].v]) x = id(); if (x === 'struct') x = id(); if (!PT[x] && !r.structs[x]) err(`unknown type '${x}' (declare the struct before the program)`); if (x === 'char' && w) err("'char*' is not valid in RPCL: use 'string'"); if (is('*')) { if (x === 'char') err("use 'string' instead of 'char *' in a .x file"); i++; } return x; };
    while (t[i].t !== 'eof') {
      if (is('const')) { i++; const a = id(); need('='); r.consts[a] = n(); need(';'); continue; }
      if (is('struct')) { i++; const nm = id(); need('{'); const fs = []; while (!is('}')) { if (t[i].t === 'eof') err(`struct ${nm} is never closed`); const ty = type(), f = id(); const dims = []; let ptr = 0; if (is('<')) { i++; if (!is('>')) i++; need('>'); if (ty !== 'string') err('arrays<> are not supported in this simulator'); ptr = 1; } if (is('[')) { i++; const c = t[i++]; need(']'); dims.push({ k: 'num', v: c.t === 'num' ? c.v : r.consts[c.v] }); } need(';'); fs.push({ id: f, type: { name: ty === 'string' ? 'char' : /double|float/.test(ty) ? 'double' : PT[ty] ? 'int' : ty, ptr }, dims }); } need('}'); need(';'); if (!fs.length) err(`struct ${nm} is empty`); r.structs[nm] = fs; continue; }
      if (is('program')) { i++; const p = { name: id(), vers: [] }; need('{'); while (is('version')) { i++; const v = { name: id(), procs: [] }; need('{'); while (!is('}')) { if (t[i].t === 'eof') err(`version ${v.name} is never closed`); const ret = type(), nm = id(); need('('); let arg = 'void'; if (!is(')')) { arg = type(); if (is(',')) err('a remote procedure takes ONE argument: group several values in a struct'); if (t[i].t === 'id') i++; if (is('<')) { i++; need('>'); } if (is(',')) err('a remote procedure takes ONE argument: group several values in a struct'); } need(')'); need('='); const num = n(); need(';'); if (v.procs.some(q => q.num === num)) err(`procedure number ${num} is used twice`); v.procs.push({ name: nm, ret, arg, num }); } need('}'); need('='); v.num = n(); need(';'); if (!v.procs.length) err(`version ${v.name} has no procedure`); p.vers.push(v); r.consts[v.name] = v.num; v.procs.forEach(q => r.consts[q.name] = q.num); } if (!p.vers.length) err(`program ${p.name} has no version`); need('}'); need('='); p.num = n(); need(';'); if (p.num < 0x20000000 || p.num > 0x3fffffff) err(`program number 0x${p.num.toString(16)} is outside the user range 0x20000000-0x3fffffff`, t[i - 1].line); r.consts[p.name] = p.num; r.progs.push(p); continue; }
      err(`unexpected '${t[i].v}' (a .x file holds const, struct and program blocks)`);
    } if (!r.progs.length) err('no program block found', 1); return r;
  }

  /* ---------- CORBA IDL ---------- */
  function parseIDL(src, file) {
    const t = L.tokenize(src.replace(/^\s*#.*$/gm, ''), file); let i = 0; const err = (m, l) => { throw new CE('IDL: ' + m, l ?? t[i].line, file); }; const is = v => t[i].v === v, need = v => { if (!is(v)) err(v === ';' ? `';' expected after line ${t[i - 1].line}` + (t[i - 1].v === '}' ? " (IDL blocks end with '};')" : '') : `'${v}' expected but found '${t[i].v}'`, v === ';' ? t[i - 1].line : undefined); i++; }, id = () => { if (t[i].t !== 'id') err(`name expected, found '${t[i].v}'`); return t[i++].v; };
    const r = { modules: [], structs: Object.create(null), typedefs: Object.create(null), ifaces: Object.create(null), exceptions: Object.create(null) }; const P = new Set('short long float double char boolean octet string void any wstring wchar Object'.split(' '));
    const type = () => { if (is('sequence')) { i++; need('<'); const e = type(); if (is(',')) { i += 2; } if (!is('>')) err("'>' expected in sequence<…>"); i++; return { seq: e }; } if (is('::')) i++; let x = id(); if (x === 'unsigned') { x = id(); if (x === 'long' && is('long')) i++; return { p: x }; } if (x === 'long' && is('long')) { i++; return { p: 'long' }; } if (x === 'int') err("IDL has no 'int': use 'long' (mapped to Java int)"); if (x === 'String') err("IDL writes 'string' in lower case"); while (is('::')) { i++; x = id(); } if (!P.has(x) && !r.structs[x] && !r.typedefs[x] && !r.ifaces[x] && x !== 'Date') err(`unknown type '${x}'`, t[i - 1].line); return { p: x }; };
    const body = end => {
      while (!(end ? is('}') : t[i].t === 'eof')) {
        if (t[i].t === 'eof') err("reached end of file: a '{' is never closed"); const k = t[i].v;
        if (k === 'module') { i++; r.modules.push(id()); need('{'); body(true); need('}'); need(';'); }
        else if (k === 'struct' || k === 'exception') { i++; const n = id(), f = []; need('{'); while (!is('}')) { const ty = type(); do f.push([id(), ty]); while (is(',') && ++i); need(';'); } need('}'); need(';'); r[k === 'struct' ? 'structs' : 'exceptions'][n] = f; }
        else if (k === 'typedef') { i++; const ty = type(); r.typedefs[id()] = ty; need(';'); } else if (k === 'readonly' || k === 'attribute') { while (!is(';')) i++; i++; }
        else if (k === 'interface') { i++; const n = id(), ops = {}; r.ifaces[n] = ops; if (is(':')) { i++; do id(); while (is(',') && ++i); } need('{'); while (!is('}')) { if (t[i].t === 'eof') err(`interface ${n} is never closed`); if (is('readonly') || is('attribute')) { while (!is(';')) i++; i++; continue; } if (is('oneway')) i++; const ret = type(), o = id(), ps = []; need('('); if (!is(')')) do { if (!['in', 'out', 'inout'].includes(t[i].v)) err(`parameter of ${o}() needs a passing mode: in, out or inout`); const mode = id(); ps.push({ mode, type: type(), id: id() }); } while (is(',') && ++i); need(')'); let raises = []; if (is('raises')) { i++; need('('); do { const x = id(); if (!r.exceptions[x]) err(`exception '${x}' is not declared`); raises.push(x); } while (is(',') && ++i); need(')'); } need(';'); ops[o] = { ret, ps, raises }; } need('}'); need(';'); }
        else err(`unexpected '${k}'`);
      }
    }; body(false); return r;
  }
  const idlT = t => t.seq ? 'sequence<' + idlT(t.seq) + '>' : t.p;

  return { World, JavaVM, CProg, parseX, parseIDL, idlT, netConnect, netSend, netClose, netListen, udpOpen, udpSend, Fatal, CompileError: CE, JThrow };
})();
 if (typeof module !== 'undefined') module.exports = Runtime;
