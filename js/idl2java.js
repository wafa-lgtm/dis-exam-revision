/* What the IDL compiler does: turn an IDL file into Java sources (types, interface, POA skeleton). */
const IDL2J = (() => {
  const M = { string: 'String', wstring: 'String', long: 'int', short: 'short', double: 'double', float: 'float', boolean: 'boolean', char: 'char', octet: 'byte', void: 'void', any: 'Object' };
  return function (d) {
    const ty = t => { if (t.seq) return ty(t.seq) + '[]'; if (d.typedefs[t.p]) return ty(d.typedefs[t.p]); return M[t.p] || t.p; };
    const out = [];
    for (const [n, f] of Object.entries(d.structs)) out.push({ name: n + '.java', src: `public class ${n} { ${f.map(([i, t]) => `public ${ty(t)} ${i};`).join(' ')} public ${n}() {} public ${n}(${f.map(([i, t]) => `${ty(t)} ${i}_`).join(', ')}) { ${f.map(([i]) => `${i} = ${i}_;`).join(' ')} } }` });
    for (const [n, f] of Object.entries(d.exceptions)) out.push({ name: n + '.java', src: `public class ${n} extends UserException { ${f.map(([i, t]) => `public ${ty(t)} ${i};`).join(' ')} public ${n}() {} ${f.length ? `public ${n}(${f.map(([i, t]) => `${ty(t)} ${i}_`).join(', ')}) { ${f.map(([i]) => `${i} = ${i}_;`).join(' ')} }` : ''} }` });
    for (const [n, ops] of Object.entries(d.ifaces)) {
      out.push({ name: n + '.java', src: `public interface ${n} { ${Object.entries(ops).map(([o, s]) => `${ty(s.ret)} ${o}(${s.ps.map(p => ty(p.type) + ' ' + p.id).join(', ')})${s.raises.length ? ' throws ' + s.raises.join(', ') : ''};`).join(' ')} }` });
      out.push({ name: n + 'POA.java', src: `public abstract class ${n}POA implements ${n} { }` });
    }
    return out;
  };
})();
 if (typeof module !== 'undefined') module.exports = IDL2J;
