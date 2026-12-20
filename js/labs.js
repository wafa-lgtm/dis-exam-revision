/* Code missions. Each has files (solution text comes from SOL, generated from app/sol), starters, hints, steps and tests run on the simulator. */
const LABS = (() => {
  const R = typeof Runtime !== 'undefined' ? Runtime : require('./runtime.js');
  const IDL = typeof IDL2J !== 'undefined' ? IDL2J : require('./idl2java.js');
  const SOLS = typeof SOL !== 'undefined' ? SOL : require('./sol.js');

  /* ---------- building blocks for tests ---------- */
  class Fail extends Error { }
  const fail = m => { throw new Fail(m); };
  const pick = (files, ...names) => names.map(n => ({ name: n, src: files[n] ?? '' }));
  const java = (w, name, files, main, o = {}) => { const p = w.proc(name, { stdin: o.stdin || '', eof: o.eof !== false }); new R.JavaVM(files, o.opt).start(p, main, o.args || []); return p; };
  const c = (w, name, files, o = {}) => { const p = w.proc(name, { stdin: o.stdin || '', eof: o.eof !== false }); new R.CProg(files, o.opt || {}).start(p, o.args || []); return p; };
  const go = (w, who) => { const r = w.run(); if (r === 'busy' || r === 'limit') fail('The program never stops working: there is an endless loop that never waits. Look for a while(true) without accept(), readLine() or recv().'); return r; };
  const alive = (p, port) => { if (p.crashed) fail(`The server stopped: ${p.crashed}`); if (p.exit != null) fail('The server ended by itself. It must stay active to accept other clients.'); if (port && !p.net.tcp.has(port) && !p.net.udp.has(port)) fail(`Nothing is listening on port ${port}.`); };
  const probe = (w, port, name = 'tester') => { const p = w.proc(name); const r = R.netConnect(p, 'localhost', port); if (r.e) fail(`Connection refused on port ${port}.`); return { p, e: r.end, send(s) { R.netSend(r.end, s); }, take() { const s = r.end.buf; r.end.buf = ''; return s; }, close() { R.netClose(r.end); } }; };
  const show = s => s === '' ? 'nothing' : '“' + String(s).replace(/\n/g, '\\n') + '”';
  const same = (got, want, what) => { if (got !== want) fail(`${what}: expected ${show(want)}, received ${show(got)}.`); };
  const has = (out, re, msg) => { if (!re.test(out)) fail(`${msg} Your program displayed: ${show(out.trim().slice(0, 160))}.`); };
  const boot = (w, p, port) => { go(w); alive(p, port); return p; };
  const code = s => s.replace(/\/\*[\s\S]*?\*\/|\/\/.*|^\s*#.*$/gm, '').replace(/"(?:\\.|[^"\\])*"/g, '""');

  const echoServer = (w, files) => null;
  const jsEcho = (w, port) => { const p = w.proc('server'); const l = R.netListen(p, port); const ends = []; p.spawn((function* () { for (; ;) { yield { wait: () => l.q.length || ends.some(e => e.buf.includes('\n') || (e.eof && !e.done)) }; while (l.q.length) ends.push(l.q.shift()); for (const e of ends) { while (e.buf.includes('\n')) { const i = e.buf.indexOf('\n'); const s = e.buf.slice(0, i); e.buf = e.buf.slice(i + 1); if (s.toLowerCase() === 'exit') R.netClose(e); else R.netSend(e, s + '\n'); p.got = (p.got || []).concat(s); } if (e.eof && !e.done) { e.done = true; R.netClose(e); } } } })(), 'main'); return p; };
  const jsCalc = (w, port) => { const p = w.proc('server'); const l = R.netListen(p, port); p.got = []; p.spawn((function* () { for (; ;) { yield { wait: () => l.q.length }; const e = l.q.shift(); const ls = []; while (ls.length < 3) { yield { wait: () => e.buf.includes('\n') || e.eof }; if (!e.buf.includes('\n')) break; const i = e.buf.indexOf('\n'); ls.push(e.buf.slice(0, i)); e.buf = e.buf.slice(i + 1); } p.got.push(...ls); const n = ls.map(x => parseFloat((x || '').split(':')[1])); const op = (ls[2] || '').split(':')[1]; const ok = ls.length === 3 && /^NUMBER:/.test(ls[0]) && /^NUMBER:/.test(ls[1]) && /^OPERATOR:/.test(ls[2]); const r = { '+': n[0] + n[1], '-': n[0] - n[1], '*': n[0] * n[1], '/': n[0] / n[1] }[op]; R.netSend(e, (!ok ? 'ERROR:Bad format' : op === '/' && n[1] === 0 ? 'ERROR:Division by zero' : 'RESULT:' + r) + '\n'); R.netClose(e); } })(), 'main'); return p; };

  /* shared tests */
  const calcTests = (start) => [
    ['Adds, subtracts, multiplies and divides', f => { const w = new R.World(); boot(w, start(w, f), 5003); for (const [a, b, o, r] of [[12, 3, '+', 15], [12, 3, '-', 9], [12, 3, '*', 36], [12, 5, '/', 2.4]]) { const t = probe(w, 5003); t.send(`NUMBER:${a}\nNUMBER:${b}\nOPERATOR:${o}\n`); go(w); const g = t.take(); if (!/^RESULT:/.test(g)) fail(`${a} ${o} ${b}: expected a line RESULT:${r}, received ${show(g)}.`); if (!g.endsWith('\n')) fail('The answer must end with \\n, otherwise the client’s readLine() waits forever.'); if (Math.abs(parseFloat(g.slice(7)) - r) > 1e-6) fail(`${a} ${o} ${b}: expected ${r}, received ${show(g)}.`); t.close(); go(w); } }],
    ['Decimals are accepted', f => { const w = new R.World(); boot(w, start(w, f), 5003); const t = probe(w, 5003); t.send('NUMBER:12.5\nNUMBER:2\nOPERATOR:*\n'); go(w); const g = t.take(); if (!/^RESULT:25(\.0*)?\n$/.test(g)) fail(`12.5 * 2: expected RESULT:25.0, received ${show(g)}.`); }],
    ['Division by zero gives ERROR', f => { const w = new R.World(); const s = start(w, f); boot(w, s, 5003); const t = probe(w, 5003); t.send('NUMBER:8\nNUMBER:0\nOPERATOR:/\n'); go(w); const g = t.take(); if (!/^ERROR:.+\n$/.test(g)) fail(`8 / 0: expected ERROR:<message>, received ${show(g)}.`); alive(s, 5003); }],
    ['A bad line does not kill the server', f => { const w = new R.World(); const s = start(w, f); boot(w, s, 5003); let t = probe(w, 5003); t.send('HELLO\nNUMBER:1\nOPERATOR:+\n'); go(w); const g = t.take(); alive(s, 5003); if (!/^ERROR/.test(g)) fail(`A line without NUMBER: must receive ERROR:…, received ${show(g)}.`); t.close(); go(w); t = probe(w, 5003); t.send('NUMBER:1\nNUMBER:1\nOPERATOR:+\n'); go(w); if (!/^RESULT:2/.test(t.take())) fail('After a bad request, the next client is not served.'); }]
  ];
  const rpcStart = (n, files, w) => c(w, n + '_server', pick(files, n + '_server.c'), { opt: { x: { name: n + '.x', src: files[n + '.x'] }, rpcServer: true } });
  const rpcCli = (n, files, w, args, stdin = '') => c(w, n + '_client', pick(files, n + '_client.c'), { opt: { x: { name: n + '.x', src: files[n + '.x'] } }, args, stdin });
  const idlOf = (f, n) => R.parseIDL(f[n], n);

  const L = [
    { id: 'tp2e1', g: 'Lab 2', n: 'Ex 1', t: 'Connect without data', lang: 'Java', lv: 1, files: ['Server.java', 'Client.java'], run: [['Server', ['Server.java'], 'Server'], ['Client', ['Client.java'], 'Client']], port: 5000,
      brief: 'A server waits on port <b>5000</b>. A client connects, both display a message, the connection closes at once. The server keeps accepting other clients.',
      steps: ['new ServerSocket(port)', 'accept() in a loop', 'close the client socket', 'client: new Socket("localhost", port)'],
      hints: ['ServerSocket does socket + bind + listen in one line.', 'accept() returns a Socket: keep it in a variable and close it.', 'Put accept() inside while (true). Put everything in try / catch (IOException e).', 'Always give the port a value: int port = 5000;'],
      start: { 'Server.java': `import java.io.IOException;
import java.net.ServerSocket;
import java.net.Socket;

public class Server {
    public static void main(String[] args) {
        int port = 5000;
        // 1. create the ServerSocket (inside try)
        // 2. loop: accept a client, display a message, close the client socket
    }
}
`, 'Client.java': `import java.io.IOException;
import java.net.Socket;

public class Client {
    public static void main(String[] args) {
        // connect to localhost:5000, display a message, close
    }
}
` },
      tests: [['The server listens on port 5000', f => { const w = new R.World(); boot(w, java(w, 'server', pick(f, 'Server.java'), 'Server'), 5000); }], ['It closes the connection after the message', f => { const w = new R.World(); const s = boot(w, java(w, 'server', pick(f, 'Server.java'), 'Server'), 5000); const before = s.out; const t = probe(w, 5000); go(w); if (!t.e.eof) fail('The client socket stays open. Call close() on the socket returned by accept().'); if (s.out === before) fail('The server must display a message when a client connects.'); }], ['It accepts a second and a third client', f => { const w = new R.World(); const s = boot(w, java(w, 'server', pick(f, 'Server.java'), 'Server'), 5000); for (let i = 0; i < 3; i++) { const t = probe(w, 5000); go(w); alive(s, 5000); t.close(); go(w); } }], ['The client connects and displays a message', f => { const w = new R.World(); boot(w, java(w, 'server', SOLS.tp2e1.map(x => x).filter(x => x.name === 'Server.java'), 'Server'), 5000); const k = java(w, 'client', pick(f, 'Client.java'), 'Client'); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (!k.calls.Socket) fail('The client did not open a connection.'); if (!k.out.trim()) fail('The client must display a confirmation.'); }], ['With no server, the client shows an error and does not crash', f => { const w = new R.World(); const k = java(w, 'client', pick(f, 'Client.java'), 'Client'); go(w); if (k.crashed) fail('The client crashed: ' + k.crashed + '. Catch IOException.'); if (!k.out.trim()) fail('Display the error message in the catch block.'); }]],
      ask: ['accept() is called and nobody connects: what does the server do?', 'It is blocked. This is normal: accept() is a blocking call.'] },
    { id: 'tp2e2', g: 'Lab 2', n: 'Ex 2', t: 'Echo server', lang: 'Java', lv: 2, here: 1, files: ['EchoServer.java', 'EchoClient.java'], run: [['EchoServer', ['EchoServer.java'], 'EchoServer'], ['EchoClient', ['EchoClient.java'], 'EchoClient']], port: 5000,
      brief: 'The server sends back exactly what the client sends, line after line, until the client sends <b>exit</b>. Port <b>5000</b>. <i>This is where you stopped: take it slowly.</i>',
      steps: ['BufferedReader in ← getInputStream()', 'PrintWriter out ← getOutputStream(), true', 'while ((message = in.readLine()) != null)', 'exit → break, else out.println(message)'],
      hints: ['Reading text takes three layers: getInputStream() gives bytes, InputStreamReader gives characters, BufferedReader gives lines.', 'The second argument true of PrintWriter means autoflush. Without it the text stays in the buffer.', 'readLine() returns null when the other side closes.', 'Order on the client: keyboard.readLine(), out.println(), test exit, in.readLine(), display.'],
      start: { 'EchoServer.java': `import java.io.*;
import java.net.*;

public class EchoServer {
    public static void main(String[] args) {
        int port = 5000;

        try (ServerSocket serverSocket = new ServerSocket(port)) {
            while (true) {
                Socket clientSocket = serverSocket.accept();
                // 1. create "in" (BufferedReader) and "out" (PrintWriter with autoflush)
                // 2. read line by line; "exit" stops; otherwise send the line back
                clientSocket.close();
            }
        } catch (IOException e) {
            System.out.println("Server error: " + e.getMessage());
        }
    }
}
`, 'EchoClient.java': `import java.io.*;
import java.net.*;

public class EchoClient {
    public static void main(String[] args) {
        try (Socket socket = new Socket("localhost", 5000)) {
            // 1. in, out, and keyboard (BufferedReader on System.in)
            // 2. loop: read keyboard, send, stop on exit, read the answer, display it
        } catch (IOException e) {
            System.out.println("Client error: " + e.getMessage());
        }
    }
}
` },
      tests: [['Echoes one line exactly', f => { const w = new R.World(); boot(w, java(w, 'server', pick(f, 'EchoServer.java'), 'EchoServer'), 5000); const t = probe(w, 5000); t.send('Bonjour\n'); go(w); const g = t.take(); if (!g) fail('You sent “Bonjour” and nothing came back. Did you give true to PrintWriter (autoflush) and use println?'); same(g, 'Bonjour\n', 'Echo of “Bonjour”'); }], ['Keeps echoing in a loop', f => { const w = new R.World(); boot(w, java(w, 'server', pick(f, 'EchoServer.java'), 'EchoServer'), 5000); const t = probe(w, 5000); for (const s of ['one', 'two words', '3']) { t.send(s + '\n'); go(w); same(t.take(), s + '\n', `Echo of “${s}”`); } }], ['exit ends this client, not the server', f => { const w = new R.World(); const s = boot(w, java(w, 'server', pick(f, 'EchoServer.java'), 'EchoServer'), 5000); let t = probe(w, 5000); t.send('exit\n'); go(w); if (!t.e.eof) fail('After “exit” the server must close the connection of this client.'); alive(s, 5000); t = probe(w, 5000); t.send('again\n'); go(w); same(t.take(), 'again\n', 'Second client'); }], ['The client converses and stops on exit', f => { const w = new R.World(); const s = jsEcho(w, 5000); const k = java(w, 'client', pick(f, 'EchoClient.java'), 'EchoClient', { stdin: 'hello\nsalam\nexit\n' }); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (!(s.got || []).includes('hello')) fail(`The server received ${show((s.got || []).join(', '))}. It should receive “hello” as a complete line (println).`); has(k.out, /hello[\s\S]*salam/, 'The client must display the answers of the server.'); if (k.exit == null) fail('After “exit” the client does not stop.'); }]],
      ask: ['Start two clients at the same time with this server. What happens to the second one?', 'It connects but gets no answer until the first one leaves: one process serves one client at a time. This is the reason for Exercise 3.'] },
    { id: 'tp2e3', g: 'Lab 2', n: 'Ex 3', t: 'Multi-client echo with threads', lang: 'Java', lv: 3, files: ['MultiEchoServer.java'], run: [['MultiEchoServer', ['MultiEchoServer.java'], 'MultiEchoServer'], ['Client A', [], 'EchoClient', 'tp2e3'], ['Client B', [], 'EchoClient', 'tp2e3']], port: 5002,
      brief: 'Port <b>5002</b>. Each client gets its <b>own thread</b>. The main thread only accepts. Two clients must be served at the same time.',
      steps: ['main: while (true) accept()', 'new Thread(() -> handleClient(client)).start()', 'handleClient: streams, echo loop, close'],
      hints: ['Move the echo loop of Exercise 2 into a method handleClient(Socket client).', 'Start the thread with start(), not run(). run() stays in the same thread.', 'handleClient needs its own try/catch: the lambda of a thread cannot throw IOException.', 'Do not close the client socket in main: the thread is still using it.'],
      start: { 'MultiEchoServer.java': `import java.io.*;
import java.net.*;

public class MultiEchoServer {
    private static final int PORT = 5002;

    public static void main(String[] args) {
        try (ServerSocket server = new ServerSocket(PORT)) {
            System.out.println("Multi-client server on " + PORT);
            while (true) {
                Socket client = server.accept();
                // give this client to a new thread
            }
        } catch (IOException e) {
            System.err.println("Server error: " + e.getMessage());
        }
    }

    private static void handleClient(Socket client) {
        // streams + echo loop + close
    }
}
` },
      tests: [['Echoes one client', f => { const w = new R.World(); boot(w, java(w, 'server', pick(f, 'MultiEchoServer.java'), 'MultiEchoServer'), 5002); const t = probe(w, 5002); t.send('hi\n'); go(w); same(t.take(), 'hi\n', 'Echo'); }], ['Serves three clients at the same time', f => { const w = new R.World(); const s = boot(w, java(w, 'server', pick(f, 'MultiEchoServer.java'), 'MultiEchoServer'), 5002); const ts = [1, 2, 3].map(i => probe(w, 5002, 'client ' + i)); go(w); for (const i of [2, 0, 1]) { ts[i].send('from ' + (i + 1) + '\n'); go(w); const g = ts[i].take(); if (!g) fail(`Client ${i + 1} gets no answer while the others are connected: the clients are handled one after another. Start a thread for each accept() with start().`); same(g, `from ${i + 1}\n`, `Client ${i + 1}`); } if (!s.calls.Thread) fail('No Thread was started.'); }], ['One client leaving does not disturb the others', f => { const w = new R.World(); const s = boot(w, java(w, 'server', pick(f, 'MultiEchoServer.java'), 'MultiEchoServer'), 5002); const a = probe(w, 5002), b = probe(w, 5002); a.send('exit\n'); go(w); if (!a.e.eof) fail('“exit” must close the socket of this client.'); b.send('still here\n'); go(w); same(b.take(), 'still here\n', 'Other client'); const d = probe(w, 5002); d.close(); go(w); alive(s, 5002); }]],
      ask: ['What is the role of the main thread?', 'It only accepts connections and hands each client to a worker thread, then returns to accept().'] },
    { id: 'tp2e3c', g: 'Lab 2', n: 'Ex 3 (C)', t: 'Multi-client echo in C', lang: 'C', lv: 4, files: ['multi_echo_server.c'], run: [['server', ['multi_echo_server.c'], null], ['Client A', [], 'EchoClient', 'tp2e3'], ['Client B', [], 'EchoClient', 'tp2e3']], port: 5002,
      brief: 'The same server in C with <code>pthread_create</code>. Port <b>5002</b>. The Java client of Exercise 3 can talk to it: the protocol is the same, the language does not matter.',
      steps: ['socket(), bind(), listen()', 'while (1) accept()', 'malloc a copy of the descriptor', 'pthread_create + pthread_detach', 'thread: recv, send, close'],
      hints: ['S B L A: socket(AF_INET, SOCK_STREAM, 0), then bind with htons(PORT), listen, accept.', 'The thread function has the form void *handle_client(void *arg).', 'recv() returns 0 when the client closes: leave the loop.', 'Copy the descriptor with malloc, otherwise the next accept() can overwrite it.'],
      start: { 'multi_echo_server.c': `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <pthread.h>
#include <arpa/inet.h>
#include <sys/socket.h>

#define PORT 5002
#define SIZE 1024

void *handle_client(void *arg) {
    int client = *(int *)arg;
    free(arg);
    char buffer[SIZE];
    /* loop: recv; stop if 0 or "exit"; send back the same bytes */

    close(client);
    return NULL;
}

int main(void) {
    int server = socket(AF_INET, SOCK_STREAM, 0);

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons(PORT);

    /* bind, listen */

    while (1) {
        /* accept, copy the descriptor with malloc, create and detach a thread */
        return 0; /* remove this line */
    }
    return 0;
}
` },
      tests: [['Listens on port 5002', f => { const w = new R.World(); boot(w, c(w, 'server', pick(f, 'multi_echo_server.c')), 5002); }], ['Echoes a message', f => { const w = new R.World(); boot(w, c(w, 'server', pick(f, 'multi_echo_server.c')), 5002); const t = probe(w, 5002); t.send('hi\n'); go(w); same(t.take(), 'hi\n', 'Echo'); }], ['Serves two clients at the same time', f => { const w = new R.World(); const s = boot(w, c(w, 'server', pick(f, 'multi_echo_server.c')), 5002); const a = probe(w, 5002), b = probe(w, 5002); go(w); b.send('B\n'); go(w); const g = b.take(); if (!g) fail('The second client gets no answer while the first is connected. Create a thread per client.'); same(g, 'B\n', 'Client B'); a.send('A\n'); go(w); same(a.take(), 'A\n', 'Client A'); if (!s.calls.pthread_create) fail('pthread_create was not called.'); }], ['Survives a client that disconnects', f => { const w = new R.World(); const s = boot(w, c(w, 'server', pick(f, 'multi_echo_server.c')), 5002); const a = probe(w, 5002); a.close(); go(w); alive(s, 5002); const b = probe(w, 5002); b.send('ok\n'); go(w); same(b.take(), 'ok\n', 'Next client'); }]],
      ask: ['pthread_join or pthread_detach in this server, and why?', 'detach. join would block the main thread until this client ends, and accept() would never be called in the meantime.'] },
    { id: 'tp2e4', g: 'Lab 2', n: 'Ex 4', t: 'Calculation protocol', lang: 'Java', lv: 3, files: ['CalcServer.java', 'CalcClient.java'], run: [['CalcServer', ['CalcServer.java'], 'CalcServer'], ['CalcClient', ['CalcClient.java'], 'CalcClient']], port: 5003,
      brief: 'Port <b>5003</b>. The client sends three lines: <code>NUMBER:12</code>, <code>NUMBER:3</code>, <code>OPERATOR:+</code>. The server answers <code>RESULT:15.0</code> or <code>ERROR:&lt;message&gt;</code>.',
      steps: ['read exactly three lines', 'check the prefixes', 'compute with switch', 'RESULT: or ERROR:'],
      hints: ['line.startsWith("NUMBER:") then Double.parseDouble(line.substring(7)).', 'Compare text with switch or .equals(), never with ==.', 'Throw an exception for each bad case and answer "ERROR:" + e.getMessage() in one catch.', 'The client asks for two numbers then the operator, in this order.'],
      start: { 'CalcServer.java': `import java.io.*;
import java.net.*;

public class CalcServer {
    public static void main(String[] args) {
        int port = 5003;
        try (ServerSocket server = new ServerSocket(port)) {
            while (true) {
                try (Socket client = server.accept();
                     BufferedReader in = new BufferedReader(
                             new InputStreamReader(client.getInputStream()));
                     PrintWriter out = new PrintWriter(client.getOutputStream(), true)) {

                    String l1 = in.readLine();
                    String l2 = in.readLine();
                    String l3 = in.readLine();
                    // parse, compute, answer RESULT:… or ERROR:…

                } catch (IOException e) {
                    System.err.println("Client error: " + e.getMessage());
                }
            }
        } catch (IOException e) {
            System.err.println("Server error: " + e.getMessage());
        }
    }
}
`, 'CalcClient.java': `import java.io.*;
import java.net.*;
import java.util.Scanner;

public class CalcClient {
    public static void main(String[] args) {
        String host = args.length > 0 ? args[0] : "localhost";
        // connect to host:5003
        // read two numbers and an operator from the keyboard
        // send NUMBER:…, NUMBER:…, OPERATOR:… and display the answer
    }
}
` },
      tests: [...calcTests((w, f) => java(w, 'server', pick(f, 'CalcServer.java'), 'CalcServer')), ['The client follows the protocol', f => { const w = new R.World(); const s = jsCalc(w, 5003); const k = java(w, 'client', pick(f, 'CalcClient.java'), 'CalcClient', { stdin: '20\n5\n/\n' }); go(w); if (k.crashed) fail('Client: ' + k.crashed); const g = s.got; if (g.length !== 3 || !/^NUMBER:20(\.0)?$/.test(g[0]) || !/^NUMBER:5(\.0)?$/.test(g[1]) || g[2] !== 'OPERATOR:/') fail(`The server received ${show(g.join(' | '))}. Expected NUMBER:20 | NUMBER:5 | OPERATOR:/.`); has(k.out, /RESULT:4/, 'The client must display the answer of the server.'); }]],
      ask: ['To run the client on another machine, which word must change in the code?', '“localhost”. Give the IPv4 address of the server machine (ipconfig), and open port 5003 in its firewall.'] },
    { id: 'tp2e4c', g: 'Lab 2', n: 'Ex 4 (C)', t: 'Calculation server in C', lang: 'C', lv: 4, files: ['calc_server.c'], run: [['server', ['calc_server.c'], null], ['CalcClient', [], 'CalcClient', 'tp2e4']], port: 5003,
      brief: 'Question 4 of the exercise: write the calculation server again in C. Your Java client must work with it without any change. TCP is a stream, so read <b>until \\n</b>.',
      steps: ['read_line(): recv one char until \\n', 'sscanf(l1, "NUMBER:%lf", &a)', 'switch (op)', 'snprintf + strcat "\\n" + send'],
      hints: ['One recv() may contain several lines, or half a line. Reading one character at a time is slow but always right.', 'sscanf returns the number of values read: test that it is 1.', '%lf for a double in scanf, %g to display it without useless zeros.'],
      start: { 'calc_server.c': `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <arpa/inet.h>
#include <sys/socket.h>

#define PORT 5003
#define SIZE 256

int read_line(int fd, char *buf, int cap) {
    /* read one character at a time until '\\n'; return -1 if the client closed */
    return -1;
}

int main(void) {
    int s = socket(AF_INET, SOCK_STREAM, 0);

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons(PORT);
    bind(s, (struct sockaddr *)&addr, sizeof(addr));
    listen(s, 10);

    while (1) {
        int c = accept(s, NULL, NULL);
        char l1[SIZE], l2[SIZE], l3[SIZE], response[SIZE];
        /* read three lines, parse, compute, answer */

        close(c);
    }
    return 0;
}
` },
      tests: calcTests((w, f) => c(w, 'server', pick(f, 'calc_server.c'))), ask: ['Why can one recv() return “NUMBER:5\\nNUMB”?', 'TCP transports bytes, not messages. The limits of the messages must be in your protocol, here \\n.'] },
    { id: 'tp2e5', g: 'Lab 2', n: 'Ex 5', t: 'UDP chat', lang: 'C + Java', lv: 5, files: ['chat_server.c', 'ChatClient.java'], run: [['server', ['chat_server.c'], null], ['Ali', ['ChatClient.java'], 'ChatClient'], ['Sara', ['ChatClient.java'], 'ChatClient']], port: 5004,
      brief: 'Connectionless chat on port <b>5004</b>. <code>REGISTER:Ali</code> registers. <code>Ali:Salam</code> is sent to <b>all the others</b>. Errors: unknown format, client not registered. <code>Ali:exit</code> → <code>NOTIFY:Ali has disconnected</code>.',
      steps: ['server: socket(SOCK_DGRAM), bind, no listen', 'recvfrom: keep the sender’s address', 'table of clients, broadcast with sendto', 'client: one thread receives, main sends'],
      hints: ['The server recognizes a client by its address and port (sin_addr and sin_port).', 'Test in this order: REGISTER, no “:”, not registered, exit, normal message.', 'The client must listen and type at the same time: use a thread for receive().', 'setDaemon(true) lets the program end while the receiver waits.'],
      start: { 'chat_server.c': `#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <arpa/inet.h>
#include <sys/socket.h>

#define PORT 5004
#define SIZE 1024
#define MAX 20

struct client {
    struct sockaddr_in addr;
    char name[50];
    int used;
};

struct client clients[MAX];

int main(void) {
    struct sockaddr_in addr, peer;
    socklen_t len;
    char buffer[SIZE];

    int sock = socket(AF_INET, SOCK_DGRAM, 0);
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons(PORT);
    bind(sock, (struct sockaddr *)&addr, sizeof(addr));

    while (1) {
        len = sizeof(peer);
        int n = recvfrom(sock, buffer, SIZE - 1, 0, (struct sockaddr *)&peer, &len);
        buffer[n] = '\\0';
        /* REGISTER:<name>, <name>:<message>, errors */
    }
    return 0;
}
`, 'ChatClient.java': `import java.io.*;
import java.net.*;
import java.util.Scanner;

public class ChatClient {
    static final int PORT = 5004;

    public static void main(String[] args) {
        // 1. DatagramSocket, username from the keyboard, send REGISTER:<name>
        // 2. a thread that receives and displays
        // 3. loop: read the keyboard, send <name>:<text>, stop on exit
    }
}
` },
      tests: (() => { const S = (f, w) => { const s = c(w, 'server', pick(f, 'chat_server.c')); go(w); if (s.crashed) fail('Server: ' + s.crashed); if (!w.net.udp.has(5004)) fail('No UDP socket is bound to port 5004.'); return s; }; const U = (w, n) => { const p = w.proc(n), u = R.udpOpen(p, 0); return { say(m) { R.udpSend(p, u, 'localhost', 5004, m); go(w); }, got() { const r = u.q.map(x => x.data); u.q.length = 0; return r; } }; }; return [['Broadcasts to all the others, not to the sender', f => { const w = new R.World(); S(f, w); const a = U(w, 'a'), b = U(w, 'b'), d = U(w, 'd'); a.say('REGISTER:Ali'); b.say('REGISTER:Sara'); d.say('REGISTER:Yanis');[a, b, d].forEach(x => x.got()); a.say('Ali:Salam'); same(b.got().join(), 'Ali:Salam', 'Sara'); same(d.got().join(), 'Ali:Salam', 'Yanis'); if (a.got().length) fail('Ali receives his own message. Skip the sender in the loop.'); }], ['Refuses a client that is not registered', f => { const w = new R.World(); S(f, w); const a = U(w, 'a'); a.say('Ali:Salam'); const g = a.got().join(); if (!/^ERROR:.*regist/i.test(g)) fail(`Expected “ERROR: You must register before sending messages.”, received ${show(g)}.`); }], ['Refuses an unknown format', f => { const w = new R.World(); S(f, w); const a = U(w, 'a'); a.say('REGISTER:Ali'); a.got(); a.say('hello without colon'); const g = a.got().join(); if (!/^ERROR/.test(g)) fail(`Expected “ERROR: Unrecognized protocol format.”, received ${show(g)}.`); }], ['Notifies the others when a client leaves', f => { const w = new R.World(); S(f, w); const a = U(w, 'a'), b = U(w, 'b'); a.say('REGISTER:Ali'); b.say('REGISTER:Sara'); a.got(); b.got(); a.say('Ali:exit'); same(b.got().join(), 'NOTIFY:Ali has disconnected', 'Sara'); }], ['The Java client registers, sends and receives', f => { const w = new R.World(); const s = c(w, 'server', SOLS.tp2e5.filter(x => /\.c$/.test(x.name))); go(w); const b = U(w, 'b'); b.say('REGISTER:Sara'); const p = w.proc('client'); new R.JavaVM(pick(f, 'ChatClient.java')).start(p, 'ChatClient'); p.stdin = 'Ali\n'; go(w); if (p.crashed) fail('Client: ' + p.crashed); p.stdin += 'Salam\n'; go(w); same(b.got().join(), 'Ali:Salam', 'Sara'); b.say('Sara:Hi Ali'); has(p.out, /Sara:Hi Ali/, 'A message from Sara must be displayed while the client waits for the keyboard. Use a thread for receive().'); }]]; })(),
      ask: ['Why is there no listen() or accept() in this server?', 'UDP has no connection. One socket receives the datagrams of everybody, and each one carries the address of its sender.'] },
    { id: 'td2e2', g: 'Tutorial 2', n: 'Ex 2', t: 'TD2 calculator', lang: 'Java', lv: 4, files: ['CalcServer.java'], run: [['CalcServer', ['CalcServer.java'], 'CalcServer']], port: 5015, probe: 1,
      brief: 'Turn the pseudocode of Tutorial 2 into a real server on port <b>5015</b>: <code>numb:8</code> → OK, <code>numb:2</code> → OK, <code>op:/</code> → 4.0, <code>op:f</code> closes. The state (a, b) lives between two commands.',
      steps: ['a and b empty (null) for each client', 'split(":") → type, value', 'numb → store, OK', 'op → compute, then empty a and b'],
      hints: ['Use Double a = null (capital D) so that “empty” is possible.', 'The two variables are declared after accept(), not before: a new client starts with empty variables.', 'Test “f” first, then the missing operand, then the division by zero.'],
      start: { 'CalcServer.java': `import java.io.*;
import java.net.*;

public class CalcServer {
    public static void main(String[] args) throws IOException {
        ServerSocket listening = new ServerSocket(5015);
        while (true) {
            Socket service = listening.accept();
            BufferedReader in = new BufferedReader(new InputStreamReader(service.getInputStream()));
            PrintWriter out = new PrintWriter(service.getOutputStream(), true);
            Double a = null, b = null;
            boolean quit = false;

            while (!quit) {
                String message = in.readLine();
                if (message == null) break;
                // split at ":" into type and value
                // numb → store in a or b, answer OK
                // op   → f: quit, missing operand: ERROR, otherwise compute
            }
            service.close();
        }
    }
}
` },
      tests: (() => { const S = f => { const w = new R.World(); const s = java(w, 'server', pick(f, 'CalcServer.java'), 'CalcServer'); boot(w, s, 5015); const t = probe(w, 5015); return { w, s, t, ask(m) { t.send(m + '\n'); go(w); alive(s, 5015); return t.take().replace(/\n$/, ''); } }; }; const num = (g, v, l) => { if (g === '' || Math.abs(parseFloat(g) - v) > 1e-9) fail(`${l}: expected ${v}, received ${show(g)}.`); }; return [['The session of the corrected tutorial', f => { const x = S(f); same(x.ask('numb:8'), 'OK', 'numb:8'); same(x.ask('numb:2'), 'OK', 'numb:2'); num(x.ask('op:/'), 4, 'op:/'); same(x.ask('numb:5'), 'OK', 'numb:5'); same(x.ask('op:-').slice(0, 5), 'ERROR', 'op:- with one operand'); x.t.send('op:f\n'); go(x.w); if (!x.t.e.eof) fail('op:f must close the connection.'); }], ['The four operations in one session', f => { const x = S(f); for (const [a, b, o, r] of [[7, 2, '+', 9], [7, 2, '-', 5], [7, 2, '*', 14], [7, 2, '/', 3.5]]) { x.ask('numb:' + a); x.ask('numb:' + b); num(x.ask('op:' + o), r, `${a} ${o} ${b}`); } }], ['Division by zero', f => { const x = S(f); x.ask('numb:5'); x.ask('numb:0'); same(x.ask('op:/').slice(0, 5), 'ERROR', '5 / 0'); }], ['A new client starts with empty variables', f => { const x = S(f); x.ask('numb:5'); x.t.send('op:f\n'); go(x.w); const t = probe(x.w, 5015); t.send('numb:1\nop:+\n'); go(x.w); if (!/^OK\nERROR/.test(t.take())) fail('The value 5 of the previous client is still there. Declare a and b after accept().'); }]]; })(),
      ask: ['Where do you declare a and b so that two successive clients do not mix?', 'Inside the accept loop, after accept(): one pair per client.'] },
    { id: 'tp3e1', g: 'Lab 3', n: 'Ex 1', t: 'RPC Hello', lang: 'C + .x', lv: 2, files: ['hello.x', 'hello_server.c', 'hello_client.c'], run: [['hello_server', ['hello_server.c'], 'rpc:hello.x'], ['hello_client', ['hello_client.c'], 'x:hello.x', null, ['localhost']]],
      brief: 'The client calls <code>hello_1()</code> remotely and receives the text “Hello World!”. Program <b>HELLO_PROG</b>, version <b>HELLO_VERS</b>, procedure <b>HELLO</b>, no argument, returns a string.',
      steps: ['hello.x: program { version { string HELLO(void) = 1; } = 1; } = 0x20000001;', 'rpcgen -C hello.x', 'server: char **hello_1_svc(void *, struct svc_req *)', 'client: clnt_create, hello_1(NULL, clnt)'],
      hints: ['Three numbers to give: procedure, version, program. Each “}” is followed by = number ;', 'A string is a char *. The result travels by pointer, so the function returns char **.', 'static char *message = "…"; return &message;', 'Display *result, and test clnt == NULL and result == NULL.'],
      start: { 'hello.x': `program HELLO_PROG {
    version HELLO_VERS {
        /* one procedure HELLO: no argument, returns a string */
    } = 1;
} = 0x20000001;
`, 'hello_server.c': `#include "hello.h"

char **hello_1_svc(void *argp, struct svc_req *rqstp)
{
    /* return the address of a static char * */
}
`, 'hello_client.c': `#include "hello.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char *argv[])
{
    if (argc != 2) {
        printf("Usage: %s hostname\\n", argv[0]);
        exit(1);
    }
    /* clnt_create, call hello_1, test NULL, display, clnt_destroy */
    return 0;
}
` },
      tests: [['hello.x is a valid interface', f => { const x = R.parseX(f['hello.x'], 'hello.x'); const p = x.progs[0]; if (p.name !== 'HELLO_PROG' || p.vers[0].name !== 'HELLO_VERS') fail('Use the names HELLO_PROG and HELLO_VERS.'); const q = p.vers[0].procs.find(y => y.name === 'HELLO'); if (!q) fail('The procedure HELLO is missing.'); if (q.ret !== 'string') fail('HELLO must return a string.'); if (q.arg !== 'void') fail('HELLO takes no argument: write HELLO(void).'); }], ['The client displays the text sent by the server', f => { const w = new R.World(); const s = rpcStart('hello', f, w); go(w); if (s.crashed) fail('Server: ' + s.crashed); const k = rpcCli('hello', f, w, ['localhost']); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (!k.calls.rpc) fail('The client never called hello_1().'); has(k.out, /hello/i, 'The client must display the string received.'); }], ['With no server, the client explains the problem', f => { const w = new R.World(); const k = rpcCli('hello', f, w, ['localhost']); go(w); if (k.crashed) fail('The client crashed: ' + k.crashed + '. Test clnt == NULL.'); if (!/not registered/.test(k.out)) fail('Call clnt_pcreateerror(argv[1]) when clnt is NULL.'); }]],
      ask: ['Which generated file contains hello_1()?', 'hello_clnt.c, the client stub. hello_svc.c contains the skeleton and the main() of the server.'] },
    { id: 'tp3e2', g: 'Lab 3', n: 'Ex 2', t: 'RPC computation server', lang: 'C + .x', lv: 3, files: ['compute.x', 'compute_server.c', 'compute_client.c'], run: [['compute_server', ['compute_server.c'], 'rpc:compute.x'], ['compute_client', ['compute_client.c'], 'x:compute.x', null, ['localhost']]],
      brief: 'Four remote procedures ADD, SUB, MUL, DIV on two integers. Program <b>COMP_PROG</b>, version <b>COMP_VERS</b>. Safe division: the client displays an error when the divisor is 0. Menu: 1 ADD, 2 SUB, 3 MUL, 4 DIV.',
      steps: ['struct operands { int a; int b; };', 'four procedures numbered 1 to 4', 'four functions xxx_1_svc with a static result', 'client: two integers, choice, switch, display'],
      hints: ['Declare the struct before the program.', 'Use argp->a (pointer), not argp.a.', 'For the division by zero the procedure returns INT_MIN (from <limits.h>) and the client recognizes it.', 'Compile with compute_xdr.c: the struct needs the XDR conversion.'],
      start: { 'compute.x': `/* structure with two integers, then the program with 4 procedures */
`, 'compute_server.c': `#include "compute.h"
#include <limits.h>

int *add_1_svc(operands *argp, struct svc_req *rqstp)
{
    static int result;
    result = argp->a + argp->b;
    return &result;
}

/* sub_1_svc, mul_1_svc, div_1_svc */
`, 'compute_client.c': `#include "compute.h"
#include <stdio.h>
#include <stdlib.h>
#include <limits.h>

int main(int argc, char *argv[])
{
    CLIENT *clnt;
    operands args;
    int choice;
    int *result = NULL;

    if (argc != 2) {
        printf("Usage: %s hostname\\n", argv[0]);
        exit(1);
    }
    /* clnt_create, scanf of a, b and choice, switch, test NULL, display */
    return 0;
}
` },
      tests: [['compute.x declares the struct and 4 procedures', f => { const x = R.parseX(f['compute.x'], 'compute.x'); if (!x.structs.operands) fail('The struct must be called operands.'); if (x.structs.operands.length !== 2) fail('operands must contain two integers.'); const q = x.progs[0].vers[0].procs.map(p => p.name); for (const n of ['ADD', 'SUB', 'MUL', 'DIV']) if (!q.includes(n)) fail(`Procedure ${n} is missing.`); if (x.progs[0].name !== 'COMP_PROG') fail('The program must be called COMP_PROG.'); }], ...[['Addition and subtraction', [['20\n5\n1\n', 25], ['20\n5\n2\n', 15]]], ['Multiplication and integer division', [['20\n5\n3\n', 100], ['7\n2\n4\n', 3]]]].map(([n, cs]) => [n, f => { const w = new R.World(); const s = rpcStart('compute', f, w); go(w); if (s.crashed) fail('Server: ' + s.crashed); for (const [i, r] of cs) { const k = rpcCli('compute', f, w, ['localhost'], i); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (!new RegExp('(^|[^\\d-])' + r + '(\\D|$)').test(k.out.split(/choice|choose|operation/i).pop())) fail(`Input ${i.trim().replace(/\n/g, ', ')}: expected ${r}. Displayed: ${show(k.out.trim().slice(-60))}.`); } }]), ['Division by zero is safe', f => { const w = new R.World(); const s = rpcStart('compute', f, w); go(w); const k = rpcCli('compute', f, w, ['localhost'], '20\n0\n4\n'); go(w); if (s.crashed || s.exit != null) fail('The server crashed on the division by zero. Test argp->b == 0 first.'); if (/-2147483648/.test(k.out)) fail('The client displays INT_MIN as if it were a result. Recognize this special value.'); has(k.out, /zero|error|impossible/i, 'The client must announce the division by zero.'); }]],
      ask: ['Why must compute_xdr.c be compiled here, and not in Exercise 1?', 'The structure operands must be encoded and decoded (XDR). Exercise 1 had no structure, so rpcgen made no _xdr.c file.'] },
    { id: 'add', g: 'Tutorial 3', n: 'Ex 2', t: 'Remote addition', lang: 'C + .x', lv: 2, files: ['add.x', 'add_server.c', 'add_client.c'], run: [['add_server', ['add_server.c'], 'rpc:add.x'], ['add_client', ['add_client.c'], 'x:add.x', null, ['localhost', '5', '3']]],
      brief: 'The example of the course. <code>./add_client localhost 5 3</code> displays <code>5 + 3 = 8</code>. Write it without looking: this is the most probable RPC question on paper.',
      steps: ['add.x', 'add_1_svc', 'clnt_create(…, "udp")', 'atoi(argv[2]), atoi(argv[3])', 'add_1(&args, clnt)'],
      hints: ['The numbers come from the command line: args.a = atoi(argv[2]).', 'argc must be at least 4: program, host, a, b.', 'Program number of the course: 0x31230000.'],
      start: { 'add.x': `struct operands {

};

program ADD_PROG {

} = 0x31230000;
`, 'add_server.c': `#include "add.h"

`, 'add_client.c': `#include "add.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char *argv[])
{

    return 0;
}
` },
      tests: [['add.x is valid', f => { const x = R.parseX(f['add.x'], 'add.x'); if (!x.progs[0].vers[0].procs.some(p => p.name === 'ADD')) fail('Procedure ADD is missing.'); }], ['5 + 3 = 8 and 100 + -7 = 93', f => { const w = new R.World(); const s = rpcStart('add', f, w); go(w); if (s.crashed) fail('Server: ' + s.crashed); for (const [a, b] of [[5, 3], [100, -7]]) { const k = rpcCli('add', f, w, ['localhost', String(a), String(b)]); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (!k.calls.rpc) fail('The addition must be made by the server: call add_1(&args, clnt).'); if (!new RegExp('(^|\\D)' + (a + b) + '\\s*$').test(k.out.trim())) fail(`Expected ${a + b} at the end, displayed ${show(k.out.trim())}.`); } }], ['The result is static', f => { if (!/static\s+int/.test(code(f['add_server.c']))) fail('Declare the result static: the skeleton reads it after the function has returned.'); }], ['Errors are tested', f => { const w = new R.World(); const k = rpcCli('add', f, w, ['localhost', '1', '2']); go(w); if (k.crashed) fail('With no server the client crashes. Test clnt == NULL.'); }]],
      ask: ['Where is the network code in add_1_svc()?', 'Nowhere. The skeleton receives, unpacks, calls the function, packs and sends.'] },
    { id: 'rmi', g: 'RMI', n: 'Slides', t: 'Reverse a string with RMI', lang: 'Java', lv: 3, files: ['ReverseInterface.java', 'Reverse.java', 'ReverseServer.java', 'ReverseClient.java'], run: [['ReverseServer', ['ReverseInterface.java', 'Reverse.java', 'ReverseServer.java'], 'ReverseServer'], ['ReverseClient', ['ReverseInterface.java', 'ReverseClient.java'], 'ReverseClient', null, ['Alice']]],
      brief: 'Four files. The client calls <code>reverseString("Alice")</code> on a remote object and displays <code>ecilA</code>. Registry on <b>1099</b>, name <b>MyReverse</b>.',
      steps: ['interface extends Remote, throws RemoteException', 'class extends UnicastRemoteObject implements …', 'createRegistry(1099) + Naming.rebind', 'Naming.lookup + cast'],
      hints: ['I I S C: interface, implementation, server, client.', 'The constructor must also declare throws RemoteException.', 'new StringBuilder(s).reverse().toString()', 'URL: rmi://localhost:1099/MyReverse'],
      start: { 'ReverseInterface.java': `import java.rmi.Remote;
import java.rmi.RemoteException;

public interface ReverseInterface {
    String reverseString(String s);
}
`, 'Reverse.java': `import java.rmi.RemoteException;
import java.rmi.server.UnicastRemoteObject;

public class Reverse {

}
`, 'ReverseServer.java': `import java.rmi.Naming;
import java.rmi.registry.LocateRegistry;

public class ReverseServer {
    public static void main(String[] args) {
        try {
            LocateRegistry.createRegistry(1099);
            // create the object and register it
        } catch (Exception e) {
            System.out.println(e.toString());
        }
    }
}
`, 'ReverseClient.java': `import java.rmi.Naming;

public class ReverseClient {
    public static void main(String[] args) {
        // look up the object, call reverseString(args[0]), display
    }
}
` },
      tests: [['The interface follows the two rules', f => { const s = code(f['ReverseInterface.java']); if (!/extends\s+(java\.rmi\.)?Remote\b/.test(s)) fail('The interface must extend Remote.'); if (!/throws\s+(java\.rmi\.)?RemoteException/.test(s)) fail('Each remote method must declare throws RemoteException.'); }], ['The server registers MyReverse', f => { const w = new R.World(); const s = java(w, 'server', pick(f, 'ReverseInterface.java', 'Reverse.java', 'ReverseServer.java'), 'ReverseServer'); go(w); if (s.crashed) fail('Server: ' + s.crashed); if (!w.net.rmi.has('1099/MyReverse')) fail('No object named MyReverse in the registry. ' + (s.out.trim() ? 'Server output: ' + show(s.out.trim()) : 'Call Naming.rebind().')); }], ['Alice becomes ecilA through the network', f => { const w = new R.World(); const s = java(w, 'server', pick(f, 'ReverseInterface.java', 'Reverse.java', 'ReverseServer.java'), 'ReverseServer'); go(w); for (const [a, b] of [['Alice', 'ecilA'], ['Alger', 'reglA']]) { const k = java(w, 'client', pick(f, 'ReverseInterface.java', 'ReverseClient.java'), 'ReverseClient', { args: [a] }); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (!k.calls.remote) fail('No remote call was made. ' + show(k.out.trim())); has(k.out, new RegExp(b), `Expected ${b}.`); } }]],
      ask: ['Which of the four files must be on both machines?', 'ReverseInterface: it is the contract shared by client and server.'] },
    { id: 'tp3e3', g: 'Lab 3', n: 'Ex 3', t: 'CORBA address book', lang: 'IDL + Java', lv: 4, files: ['AddressBook.idl', 'AddressBookPOAImpl.java', 'ServerPOA.java', 'Client.java'], run: [['ServerPOA', ['AddressBookPOAImpl.java', 'ServerPOA.java'], 'ServerPOA', 'idl:AddressBook.idl'], ['Client', ['Client.java'], 'Client', 'idl:AddressBook.idl']],
      brief: 'IDL with a struct <b>Contact</b> (name, phone, email), a <b>ContactList</b> and an interface <b>AddressBook</b> (add, remove, get, list). Then the servant, the server that writes <code>addressbook.ior</code>, and the client. The IDL compiler is simulated: your IDL generates the Java classes.',
      steps: ['IDL: module, struct, typedef sequence, interface', 'servant extends AddressBookPOA', 'server: init, RootPOA, activate, servant, IOR, run', 'client: init, IOR, narrow, calls, shutdown'],
      hints: ['IDL blocks end with “};”. Parameters need “in”.', 'The servant stores the contacts in a List<Contact>. list() returns contacts.toArray(new Contact[0]).', 'Server in 5 beats: init, activate, create, publish, run.', 'narrow() turns the general reference into an AddressBook.'],
      start: { 'AddressBook.idl': `module AddressBookApp {
    // struct Contact
    // typedef sequence<Contact> ContactList;
    // interface AddressBook { add, remove, get, list }
};
`, 'AddressBookPOAImpl.java': `import AddressBookApp.*;
import java.util.ArrayList;
import java.util.List;

public class AddressBookPOAImpl extends AddressBookPOA {
    private List<Contact> contacts = new ArrayList<>();

    // add, remove, get, list
}
`, 'ServerPOA.java': `import AddressBookApp.*;
import org.omg.CORBA.ORB;
import org.omg.PortableServer.POA;
import org.omg.PortableServer.POAHelper;
import java.nio.file.*;

public class ServerPOA {
    public static void main(String[] args) {
        try {
            ORB orb = ORB.init(args, null);
            POA rootPOA = POAHelper.narrow(orb.resolve_initial_references("RootPOA"));
            // activate the POA manager, create the servant,
            // get its reference, write the IOR in addressbook.ior, run
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
`, 'Client.java': `import AddressBookApp.*;
import org.omg.CORBA.ORB;
import java.nio.file.*;

public class Client {
    public static void main(String[] args) {
        try {
            ORB orb = ORB.init(args, null);
            String ior = new String(Files.readAllBytes(Paths.get("addressbook.ior")));
            // string_to_object, narrow, then use the address book
            orb.shutdown(true);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
` },
      tests: [['The IDL is valid and complete', f => { const d = idlOf(f, 'AddressBook.idl'); if (!d.structs.Contact) fail('struct Contact is missing.'); if (d.structs.Contact.map(x => x[0]).join() !== 'name,phone,email') fail('Contact must contain name, phone, email, in this order.'); const i = d.ifaces.AddressBook; if (!i) fail('interface AddressBook is missing.'); for (const o of ['add', 'remove', 'get', 'list']) if (!i[o]) fail(`Operation ${o} is missing.`); }], ['The servant adds, finds, removes and lists', f => { const g = IDL(idlOf(f, 'AddressBook.idl')); const w = new R.World(); const T = `public class T { public static void main(String[] a) { AddressBookPOAImpl b = new AddressBookPOAImpl(); b.add(new Contact("Ali","1","a@x")); b.add(new Contact("Sara","2","s@x")); System.out.println("#" + b.list().length + " " + b.get("Sara").phone); b.remove("Ali"); System.out.println("#" + b.list().length + " " + b.list()[0].name); } }`; const p = java(w, 't', [...g, ...pick(f, 'AddressBookPOAImpl.java'), { name: 'T.java', src: T }], 'T'); go(w); if (p.crashed) fail('Servant: ' + p.crashed); if (!/#2 2/.test(p.out)) fail('After two add(), list() must contain 2 contacts and get("Sara") must find her.'); if (!/#1 Sara/.test(p.out)) fail('After remove("Ali"), only Sara must remain.'); }], ['The server publishes the IOR and stays active', f => { const g = IDL(idlOf(f, 'AddressBook.idl')); const w = new R.World(); const s = java(w, 'server', [...g, ...pick(f, 'AddressBookPOAImpl.java', 'ServerPOA.java')], 'ServerPOA'); go(w); if (s.crashed) fail('Server: ' + s.crashed); if (!s.calls.activate) fail('rootPOA.the_POAManager().activate() is missing: requests would never reach the servant.'); if (!w.net.files.has('addressbook.ior')) fail('The file addressbook.ior was not written. ' + show(s.out.trim().slice(0, 120))); if (!s.calls['orb.run']) fail('Call orb.run(), otherwise the server ends.'); }], ['The client works through the ORB', f => { const g = IDL(idlOf(f, 'AddressBook.idl')); const w = new R.World(); const s = java(w, 'server', [...g, ...pick(f, 'AddressBookPOAImpl.java', 'ServerPOA.java')], 'ServerPOA'); go(w); const k = java(w, 'client', [...g, ...pick(f, 'Client.java')], 'Client'); go(w); if (k.crashed) fail('Client: ' + k.crashed); if (/Exception|INV_OBJREF/.test(k.out)) fail('Client: ' + k.out.trim().split('\n')[0]); if (!(k.calls.remote >= 3)) fail('The client must call the remote object: add, get, list, remove.'); if (!k.out.trim()) fail('The client displays nothing.'); }]],
      ask: ['The servant stores contacts in an ArrayList. What happens to them when the server stops?', 'They disappear: they are only in memory. A database or a file would give persistence.'] },
    { id: 'tp3e4', g: 'Lab 3', n: 'Ex 4', t: 'CORBA matrix service', lang: 'IDL + Java', lv: 4, files: ['MatrixOps.idl', 'MatrixOpsPOAImpl.java'], run: [['ServerPOA', ['MatrixOpsPOAImpl.java', '@ServerPOA.java'], 'ServerPOA', 'idl:MatrixOps.idl'], ['Client', ['@Client.java'], 'Client', 'idl:MatrixOps.idl']],
      brief: 'A matrix is a <b>sequence of sequences</b>. Operations add, multiply, transpose, trace. The server and the client are the same as in Exercise 3, so they are provided: write the IDL and the servant.',
      steps: ['typedef sequence<long> Row; typedef sequence<Row> Matrix;', 'add: 2 loops', 'multiply: 3 loops, C[i][j] += A[i][k] * B[k][j]', 'transpose: T[j][i] = A[i][j]', 'trace: A[i][i]'],
      hints: ['IDL long is Java int, so Matrix becomes int[][].', 'multiply: rows of A, columns of B, common = rows of B.', 'The transpose of an r × c matrix is c × r: new int[cols][rows].'],
      start: { 'MatrixOps.idl': `module MatrixApp {
    // Row, Matrix, interface MatrixOps
};
`, 'MatrixOpsPOAImpl.java': `import MatrixApp.*;

public class MatrixOpsPOAImpl extends MatrixOpsPOA {

    public int[][] add(int[][] A, int[][] B) {
        return null;
    }

    public int[][] multiply(int[][] A, int[][] B) {
        return null;
    }

    public int[][] transpose(int[][] A) {
        return null;
    }

    public int trace(int[][] A) {
        return 0;
    }
}
` },
      tests: (() => { const T = (f, body) => { const g = IDL(idlOf(f, 'MatrixOps.idl')); const w = new R.World(); const p = java(w, 't', [...g, ...pick(f, 'MatrixOpsPOAImpl.java'), { name: 'T.java', src: `import java.util.Arrays; public class T { public static void main(String[] a) { MatrixOpsPOAImpl m = new MatrixOpsPOAImpl(); int[][] A = {{1,2},{3,4}}; int[][] B = {{5,6},{7,8}}; int[][] R = {{1,2,3},{4,5,6}}; ${body} } }` }], 'T'); go(w); if (p.crashed) fail('Servant: ' + p.crashed); return p.out.trim(); }; return [['The IDL defines Matrix and 4 operations', f => { const d = idlOf(f, 'MatrixOps.idl'); if (!d.typedefs.Matrix) fail('typedef … Matrix is missing.'); const i = d.ifaces.MatrixOps; if (!i) fail('interface MatrixOps is missing.'); for (const o of ['add', 'multiply', 'transpose', 'trace']) if (!i[o]) fail(`Operation ${o} is missing.`); if (R.idlT(i.trace.ret) !== 'long') fail('trace returns a long.'); }], ['add and trace', f => { same(T(f, 'System.out.println(Arrays.deepToString(m.add(A,B)) + " " + m.trace(A));'), '[[6, 8], [10, 12]] 5', 'A + B and trace(A)'); }], ['multiply, also with a rectangular matrix', f => { same(T(f, 'System.out.println(Arrays.deepToString(m.multiply(A,B)));'), '[[19, 22], [43, 50]]', 'A × B'); same(T(f, 'System.out.println(Arrays.deepToString(m.multiply(A,R)));'), '[[9, 12, 15], [19, 26, 33]]', '2×2 by 2×3'); }], ['transpose of a 2 × 3 matrix', f => { same(T(f, 'System.out.println(Arrays.deepToString(m.transpose(R)));'), '[[1, 4], [2, 5], [3, 6]]', 'Transpose'); }]]; })(),
      ask: ['Which conditions do add, multiply and trace need?', 'add: same dimensions. multiply: columns of A = rows of B. trace: square matrix.'] }
  ];
  L.forEach(m => m.sol = Object.fromEntries(SOLS[m.id].map(x => [x.name, x.src])));

  /* run every test of a mission */
  function check(m, files) {
    const res = []; let comp = null;
    for (const [name, t] of m.tests) { try { t(files); res.push({ name, ok: true }); } catch (e) { if (e instanceof R.CompileError) { comp ||= e; res.push({ name, ok: false, msg: `${e.file || ''}${e.line ? ', line ' + e.line : ''}: ${e.message}`, line: e.line, file: e.file }); if (res.length === 1 || comp) { const same = res.filter(r => !r.ok && r.msg === res[res.length - 1].msg).length; } } else if (e instanceof Fail) res.push({ name, ok: false, msg: e.message }); else res.push({ name, ok: false, msg: 'Error: ' + e.message, bug: e }); } }
    return { ok: res.every(r => r.ok), res, comp };
  }
  /* files of one terminal (solution files when the mission lends a program) */
  function program(m, i, files) {
    const [, names, main, lend] = m.run[i]; const idl = typeof lend === 'string' && lend.startsWith('idl:') ? lend.slice(4) : null; const src = lend && !idl ? Object.fromEntries(SOLS[lend].map(x => [x.name, x.src])) : files;
    let fs = names.length ? names.map(n => n[0] === '@' ? { name: n.slice(1), src: m.sol[n.slice(1)] } : { name: n, src: src[n] }) : [{ name: main + '.java', src: src[main + '.java'] }];
    if (idl) fs = [...IDL(R.parseIDL(files[idl], idl)), ...fs]; return fs;
  }
  function launch(w, m, i, files, onout) {
    const [name, names, main, , args] = m.run[i]; const p = w.proc(name, { onout, interactive: true }); const fs = program(m, i, files);
    const isC = fs.every(f => /\.c$/.test(f.name)); let warn = [];
    if (isC) { const x = typeof main === 'string' && /^(rpc|x):/.test(main) ? main.split(':')[1] : null; const g = new R.CProg(fs, { x: x && { name: x, src: files[x] }, rpcServer: /^rpc:/.test(main || '') }); warn = g.warn || []; g.start(p, args || []); } else { const vm = new R.JavaVM(fs); warn = vm.warn || []; vm.start(p, main, args || []); }
    return { p, warn };
  }
  return { list: L, check, launch, probe, World: R.World };
})();
 if (typeof module !== 'undefined') module.exports = LABS;
