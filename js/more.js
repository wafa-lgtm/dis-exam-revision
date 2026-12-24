/* Second edition of the course: 13 extra lessons, their questions, three boxes for every lesson, and the lesson of each question. */
const LESSON_Q = (() => {
  const C = i => COURSE.find(c => c.id === i).secs;
  const put = (ch, after, s) => { const a = C(ch), i = a.findIndex(x => x.id === after); a.splice(i + 1, 0, { ...s, isNew: true }); };
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const code = s => `<pre><code>${esc(s.trim())}</code></pre>`;
  const tbl = (head, rows) => `<table class="stack"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(d => `<td>${d}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  /* ================= new lessons ================= */
  put(1, 'central', { id: 'tier1', t: 'From one tier to a network (Lab 1)', pre: ['Your browser and your Apache server run on the same laptop. How many machines does the application use?', ['One', 'Two', 'None, it is on the Internet'], 0],
    h: `<p>Lab 1 builds the same small site twice. The page never changes. Only the <b>place</b> of the browser changes.</p>
${tbl(['', 'Exercise 1', 'Exercise 2'], [['Address typed', '<code>http://localhost/dis</code>', '<code>http://192.168.1.10/dis</code>'], ['Browser and server', 'Same machine', 'Two machines on a local network'], ['Architecture', '<b>1-tier</b>: interface, processing and data in one place', '<b>Client-server</b> over a network: 2-tier'], ['Who can open it', 'Only you', 'Every device of the network']])}
<h4>1-tier architecture</h4><p>Interface, processing and data are all on <b>one computer</b>. It is simple, fast and needs no network. But nobody else can use it, and if the machine stops, everything stops.</p>
<h4>How to go from 1 to 2</h4><ol><li>Connect both devices to the same network (Wi-Fi, mobile hotspot).</li><li>Find the server’s address: <code>ipconfig</code> on Windows, <code>ip addr</code> on Linux.</li><li>Start the web server.</li><li>On the other device, replace <code>localhost</code> with that address.</li></ol>
<p>With Tomcat, add the port: <code>http://192.168.1.10:8080/dis/index.html</code>, because Tomcat listens on 8080 and not on 80.</p>`,
    hook: '<code>localhost</code> means “<b>me</b>”. Typed on the phone, it means the phone.', real: 'Even in Exercise 1, the browser and Apache are two separate processes that talk through the loopback address 127.0.0.1. They are simply on one machine. There is no official solution for Lab 1, so this comparison is written from the definitions in the slides.' });

  put(2, 'url', { id: 'apps', t: 'Web, email and news: who is the client? (TD1 Ex 1)', fig: 'webarch', pre: ['Which protocol carries an email from your computer to the mail server?', ['SMTP', 'IMAP', 'HTTP'], 0],
    h: `<p>The same client-server idea serves very different applications. For each one, give three things: the <b>client</b>, the <b>server</b> and the <b>protocol</b>.</p>
${tbl(['Application', 'Client', 'Server', 'Protocol'], [['Web', 'Browser', 'DNS server, then Web server', 'DNS, HTTP'], ['Email, sending', 'User agent (mail program)', 'Local SMTP server', 'SMTP'], ['Email, reading', 'User agent', 'POP or IMAP server', 'POP, IMAP'], ['Netnews', 'User agent', 'Local NNTP server', 'NNTP']])}
<h4>Email: servers talk to servers</h4><p>Your program gives the message to a local SMTP server. This server forwards it to the next SMTP server, and so on, until the domain of the recipient. There, the message waits in a <b>mailbox file</b>. An SMTP server is therefore a server for you and a <b>client</b> of the next one.</p>
<h4>Reading from far away</h4><p>POP and IMAP exist to reach the mailbox over long distances and slow connections, for example when you travel.</p>
<h4>News</h4><p>Each article has a unique identifier. NNTP servers contact each other regularly and exchange the new articles.</p>
<h4>Proxy server</h4>${tbl(['Placed on', 'It serves to'], [['The <b>client’s</b> site', 'Reduce network delays and traffic, by keeping pages nearby'], ['The <b>server’s</b> site', 'Form a security checkpoint and reduce the load on the server']])}`,
    hook: '<b>S</b>MTP = <b>S</b>end. <b>P</b>OP = <b>P</b>ick up. NNTP = News.' });

  put(2, 'layers', { id: 'wire', t: 'Reading a real exchange (Lab 1, Wireshark)', pre: ['Your phone (192.168.1.20) asks your PC (192.168.1.10) for a page. In the response frame, which address is the source?', ['192.168.1.10', '192.168.1.20', '127.0.0.1'], 0],
    h: `<p><b>Wireshark</b> captures the frames that pass on a network card. In Lab 1 Exercise 3, you open the page from a second device and look at two frames.</p>
${tbl(['', 'Request frame', 'Response frame'], [['Source IP', 'Client (phone)', 'Server (PC)'], ['Destination IP', 'Server (PC)', 'Client (phone)'], ['Source port', 'A free port ≥ 1024, for example 51544', '80 (8080 with Tomcat)'], ['Destination port', '80 (8080 with Tomcat)', '51544, the same one'], ['HTTP content', '<code>GET /dis/ HTTP/1.1</code> and headers', '<code>HTTP/1.1 200 OK</code>, headers, then the HTML']])}
<p>The addresses and the ports are simply <b>swapped</b> between the two frames.</p>
<h4>One frame, four layers</h4><p>Open a frame and you see the layers of the last lesson, one inside the other: <b>Ethernet</b> (MAC addresses), <b>IP</b> (IP addresses), <b>TCP</b> (ports), <b>HTTP</b> (the message).</p>
<h4>Before the first GET</h4><p>TCP opens the connection with three segments: <b>SYN</b>, <b>SYN-ACK</b>, <b>ACK</b>. Only then does the browser send the HTTP request.</p>`,
    hook: 'A reply goes back the way it came: <b>swap</b> source and destination, addresses and ports.', real: 'The three-segment opening and the exact port 51544 are not on the slides. They are what you see on the screen when you do the lab. To show only these two frames, type <code>http</code> in the filter bar.' });

  put(3, 'udp', { id: 'proto', t: 'Designing a protocol (TD2 Ex 2)', fig: 'calc', pre: ['A server receives the text “5” and later the text “+”. How can it know which is a number and which is an operator?', ['Each message starts with its type', 'It guesses from the length', 'TCP tells it'], 0],
    h: `<p>TCP carries <b>bytes</b>. It does not know what they mean. The <b>application protocol</b> is the agreement between client and server about the messages. To describe one, answer three questions:</p>
<ol><li>What is the <b>format of the request</b>?</li><li>What does the server <b>do</b> with it?</li><li>What is the <b>format of the reply</b>, including errors?</li></ol>
<h4>The calculation server</h4><p>One command per line, <code>type:value</code>, ending with <code>\\n</code>. The server keeps two variables for each client, <b>a</b> and <b>b</b>, empty at the start.</p>
${tbl(['Command', 'What the server does', 'Reply'], [['<code>numb:8</code>', 'Puts 8 in a if a is empty, otherwise in b', '<code>OK</code>'], ['<code>op:+</code>', 'If a and b are filled: computes, then empties both', 'The result'], ['<code>op:/</code> with b = 0, or an operand missing', 'Computes nothing', '<code>ERROR</code>'], ['<code>op:f</code>', 'Closes the connection', 'Nothing']])}
<h4>The same idea in Lab 2, with other words</h4>
${tbl(['TD2 Ex 2', 'Lab 2 Ex 4'], [['<code>numb:5</code>', '<code>NUMBER:5</code>'], ['<code>op:+</code>', '<code>OPERATOR:+</code>'], ['<code>13</code>', '<code>RESULT:13</code>'], ['<code>ERROR</code>', '<code>ERROR:Division by zero</code>']])}
<p><b>Why the line break?</b> In TCP, two messages can arrive stuck together, or one can arrive in two pieces. The <code>\\n</code> marks the end of each message.</p>`,
    hook: 'A protocol is <b>F-P-F</b>: Format in, Processing, Format out.' });

  put(3, 'proto', { id: 'java', t: 'The Java server and client, line by line', pre: ['Which single Java line does the work of socket(), bind() and listen()?', ['new ServerSocket(5000)', 'new Socket("localhost", 5000)', 'server.accept()'], 0],
    h: `<p>This is Lab 2 Exercise 2, the <b>echo server</b>: it sends back what it receives until the client says <code>exit</code>.</p><h4>Server</h4>
${code(`
int port = 5000;
ServerSocket serverSocket = new ServerSocket(port);     // 1
while (true) {
    Socket client = serverSocket.accept();              // 2
    BufferedReader in = new BufferedReader(
        new InputStreamReader(client.getInputStream())); // 3
    PrintWriter out = new PrintWriter(
        client.getOutputStream(), true);                 // 4
    String message;
    while ((message = in.readLine()) != null) {          // 5
        if (message.equalsIgnoreCase("exit")) break;     // 6
        out.println(message);                            // 7
    }
    client.close();                                      // 8
}`)}
${tbl(['Line', 'What it does, and why'], [['1', 'Creates the socket, attaches it to port 5000 and starts listening. Three C calls in one line.'], ['2', 'Waits. When a client arrives, returns a <b>new</b> socket for this client.'], ['3', 'To <b>read</b> text. <code>InputStreamReader</code> turns bytes into characters, <code>BufferedReader</code> gives <code>readLine()</code>.'], ['4', 'To <b>write</b> text. <code>true</code> means: send immediately after each <code>println</code> (autoflush).'], ['5', '<code>readLine()</code> waits for a full line. It returns <code>null</code> when the client has closed.'], ['6', 'Compares the <b>content</b>. Never use <code>==</code> for strings in Java.'], ['7', 'Sends the line back <b>with</b> its line break.'], ['8', 'Closes this client’s socket only. The server goes back to <code>accept()</code>.']])}
<h4>Client</h4>
${code(`
Socket socket = new Socket("localhost", 5000);   // socket + connect
// in, out: exactly as in the server
BufferedReader keyboard = new BufferedReader(new InputStreamReader(System.in));
while (true) {
    String message = keyboard.readLine();
    out.println(message);                         // send
    if (message.equalsIgnoreCase("exit")) break;
    System.out.println("Server: " + in.readLine()); // wait for the reply
}
socket.close();`)}
<p>All of this can throw an <code>IOException</code>, so it goes inside <code>try { … } catch (IOException e) { … }</code>.</p>`,
    hook: '<b>ServerSocket waits, Socket talks.</b> One ServerSocket for the server, one Socket per conversation.' });

  put(3, 'multi', { id: 'thr', t: 'Threads in Java: one worker per client', pre: ['In the multi-client server, what does the main thread do after starting a worker?', ['It goes back to accept()', 'It waits for the worker to finish', 'It stops'], 0],
    h: `<p>Lab 2 Exercise 3. Take the echo server and move the conversation into a method. Then run this method in a <b>new thread</b> for each client.</p>
${code(`
public static void main(String[] args) {
    try (ServerSocket server = new ServerSocket(5002)) {
        while (true) {
            Socket client = server.accept();                       // the main thread waits here
            Thread worker = new Thread(() -> handleClient(client)); // prepare the worker
            worker.start();                                         // run it, then loop at once
        }
    } catch (IOException e) { System.err.println(e.getMessage()); }
}

private static void handleClient(Socket client) {
    // in, out, the readLine loop, then close: the same code as before
}`)}
${tbl(['If you write', 'What happens'], [['<code>worker.start()</code>', 'The method runs in a <b>new</b> thread. The main thread continues.'], ['<code>worker.run()</code>', 'The method runs in the <b>main</b> thread. Clients are served one after the other again.'], ['<code>worker.join()</code> just after', 'The main thread waits for the end. Same problem.']])}
<h4>Shared data</h4><p>Threads share the memory of the process. If two threads change the same variable or list, <b>synchronize</b> the access (<code>synchronized</code> in Java), or an update can be lost. Local variables such as <code>in</code>, <code>out</code> and <code>line</code> are private to each thread, so the echo server needs no lock.</p>`,
    hook: '<b>start</b> = hire a worker. <b>run</b> = do the work yourself.' });

  put(3, 'thr', { id: 'cserv', t: 'The same server in C, line by line', pre: ['In C, what does recv() return when the client has closed the connection?', ['0', '−1', 'The number of clients left'], 0],
    h: `<p>In C you write every primitive yourself, and you check every return value.</p>
${code(`
int server = socket(AF_INET, SOCK_STREAM, 0);          /* 1. create */

struct sockaddr_in addr;                               /* 2. fill the address */
memset(&addr, 0, sizeof(addr));
addr.sin_family = AF_INET;
addr.sin_addr.s_addr = INADDR_ANY;
addr.sin_port = htons(5002);

bind(server, (struct sockaddr *)&addr, sizeof(addr));  /* 3. attach */
listen(server, 10);                                    /* 4. listen */

while (1) {
    int client = accept(server, NULL, NULL);           /* 5. a new descriptor */
    int *fd = malloc(sizeof(int));
    *fd = client;                                      /* 6. one copy per thread */
    pthread_t tid;
    pthread_create(&tid, NULL, handle_client, fd);     /* 7. the worker */
    pthread_detach(tid);
}`)}
${code(`
void *handle_client(void *arg) {
    int client = *(int *)arg;
    free(arg);
    char buffer[1024];
    int n;
    while ((n = recv(client, buffer, 1023, 0)) > 0) {  /* 0 = closed, -1 = error */
        buffer[n] = '\\0';                              /* make it a C string */
        if (strncmp(buffer, "exit", 4) == 0) break;
        send(client, buffer, n, 0);                    /* echo n bytes */
    }
    close(client);
    return NULL;
}`)}
${tbl(['Detail', 'Why'], [['<code>INADDR_ANY</code>', 'Accept connections on every network card of the machine'], ['<code>htons()</code>', 'Host TO Network Short: puts the two bytes of the port in network order'], ['<code>malloc</code> for the descriptor', 'If all threads received <code>&amp;client</code>, the next <code>accept()</code> could overwrite it before the thread reads it'], ['<code>buffer[n] = 0</code>', '<code>recv</code> gives bytes, not a string: it does not add the final zero'], ['<code>pthread_detach</code>', 'The thread frees its resources alone. Nobody has to wait for it.']])}
<p>In the real program, test each call: <code>if (bind(…) &lt; 0) { perror("bind"); return 1; }</code></p>`,
    hook: '<b>S</b>ome <b>B</b>rave <b>L</b>ions <b>A</b>ttack: socket, bind, listen, accept. In C you write all four. In Java, <code>new ServerSocket</code> does the first three.' });

  put(4, 'dev', { id: 'xfile', t: 'Writing a .x file: hello and compute (Lab 3)', pre: ['A remote procedure must receive two integers. How do you declare it in the .x file?', ['With one struct that holds both', 'With two parameters', 'With two procedures'], 0],
    h: `<p>The <code>.x</code> file is the contract. You must be able to write one without help. Here are the two of Lab 3.</p>
${code(`
/* hello.x: no argument, returns a text */
program HELLO_PROG {
    version HELLO_VERS {
        string HELLO(void) = 1;
    } = 1;
} = 0x20000001;`)}
${code(`
/* compute.x: two integers in, one out, four procedures */
struct operands {
    int a;
    int b;
};
program COMP_PROG {
    version COMP_VERS {
        int ADD(operands) = 1;
        int SUB(operands) = 2;
        int MUL(operands) = 3;
        int DIV(operands) = 4;
    } = 1;
} = 0x20000002;`)}
<h4>Three numbers identify a procedure</h4><p>Program number, version number, procedure number. The version lets old and new clients live together. Numbers chosen by users start at <code>0x20000000</code>.</p>
<h4>How the names change in C</h4>
${tbl(['In the .x file', 'Client calls', 'You write on the server'], [['<code>HELLO</code>, version 1', '<code>hello_1(NULL, clnt)</code>', '<code>hello_1_svc(…)</code>'], ['<code>ADD</code>, version 1', '<code>add_1(&amp;args, clnt)</code>', '<code>add_1_svc(…)</code>'], ['<code>ADD</code>, version 2', '<code>add_2(&amp;args, clnt)</code>', '<code>add_2_svc(…)</code>']])}
<h4>Everything travels by pointer</h4><p>A procedure that returns <code>int</code> gives <code>int *</code> in C. One that returns <code>string</code> (already a <code>char *</code>) gives <code>char **</code>, so you print <code>*result</code>.</p>
${code(`
char **hello_1_svc(void *argp, struct svc_req *rqstp) {
    static char *message = "Hello World!";
    return &message;
}`)}`,
    hook: 'Read the end of a .x file from the inside out: <b>procedure, version, program</b>. Three closing numbers, like floor, building, street.' });

  put(4, 'code', { id: 'gen', t: 'Inside the generated stub and skeleton', pre: ['The skeleton receives a message. How does it know which procedure to run?', ['It reads the procedure number', 'It tries them one by one', 'It asks the portmapper'], 0],
    h: `<p>You never edit these files. But reading them shows that “marshalling” is real code.</p><h4>Client stub, <code>add_clnt.c</code></h4>
${code(`
int *add_1(operands *argp, CLIENT *clnt) {
    static int clnt_res;
    if (clnt_call(clnt, ADD,
            xdr_operands, argp,        /* pack the arguments   */
            xdr_int, &clnt_res,        /* unpack the result    */
            TIMEOUT) != RPC_SUCCESS)   /* 25 seconds by default */
        return NULL;                   /* the call failed */
    return &clnt_res;
}`)}
<h4>Skeleton, <code>add_svc.c</code></h4>
${code(`
switch (rqstp->rq_proc) {              /* which procedure? */
    case ADD: /* choose xdr_operands, xdr_int and add_1_svc */ break;
    default:  svcerr_noproc(transp); return;
}
svc_getargs(transp, ...);              /* unpack the parameters */
result = add_1_svc(&argument, rqstp);  /* call YOUR procedure   */
svc_sendreply(transp, ..., result);    /* pack and send the result */`)}
${tbl(['Function', 'Side', 'Role'], [['<code>clnt_create()</code>', 'Client', 'Finds the server through the portmapper'], ['<code>clnt_call()</code>', 'Client stub', 'Sends the request and waits for the reply'], ['<code>svc_getargs()</code>', 'Skeleton', 'Unpacks the parameters'], ['<code>svc_sendreply()</code>', 'Skeleton', 'Packs and sends the result'], ['<code>xdr_operands()</code>', 'Both', 'Converts the struct to and from the network format']])}
<p>The generated <code>main()</code> of <code>add_svc.c</code> also registers the program and its version with the portmapper.</p>`,
    hook: '<b>clnt_</b> functions live on the client, <b>svc_</b> (service) functions on the server, <b>xdr_</b> functions on both.', real: 'The code is shortened. The real generated files have casts and memory cleaning around these same calls.' });

  put(5, 'arch', { id: 'vocab', t: 'The CORBA definitions to know by heart', pre: ['In CORBA, an operation is characterised by its…', ['signature', 'port number', 'IP address'], 0],
    h: `<p>One slide gives a list of definitions. They are easy marks if you know them, and easy to mix up if you do not.</p>
${tbl(['Term', 'Definition'], [['Abstract object model', 'The way of describing distributed objects'], ['Client', 'An entity able to send requests to objects that provide services'], ['Object reference', 'What the client manipulates to invoke services on a remote object'], ['Implementation object', 'The object on the server that holds the code of the methods of the operations defined in IDL'], ['Request', 'Sent by a client to ask for an operation on a target object. Contains the <b>operation</b>, the <b>target object</b> and the <b>possible parameters</b>'], ['Interface', 'Description of the set of operations available on an object, written in IDL'], ['Operation', 'An identifiable entity characterised by a signature'], ['Signature', 'Name, parameters (name, type, passing mode), result type, exceptions'], ['ORB', 'Middleware that manages the client/server relations between objects'], ['Middleware', 'Intermediary, or set of software, needed for client and server to communicate']])}
<h4>Reference or implementation?</h4><p>The <b>reference</b> is on the client: it is like a phone number. The <b>implementation object</b> is on the server: it is the person who answers.</p>
<h4>What is a CORBA application?</h4><p>A set of CORBA objects, <b>described by OMG IDL interfaces</b> and <b>communicating through the CORBA bus</b>.</p>`,
    hook: 'A request is <b>O-T-P</b>: Operation, Target, Parameters. Like an order in a restaurant: what, to which table, with what options.' });

  put(5, 'idl', { id: 'servant', t: 'From the IDL to the servant (Lab 3)', pre: ['The IDL compiler reads AddressBook.idl. Which class do you still have to write?', ['The servant, with the real methods', 'The client stub', 'The AddressBook interface'], 0],
    h: `<p>From one IDL file, the compiler generates the communication code. You write only the real work.</p>
${tbl(['Class', 'Generated or yours', 'Role'], [['<code>AddressBook</code>', 'Generated', 'The Java interface'], ['<code>AddressBookHelper</code>', 'Generated', 'Gives <code>narrow()</code>, to turn a general reference into an AddressBook'], ['<code>_AddressBookStub</code>', 'Generated', 'The stub (souche), client side'], ['<code>AddressBookPOA</code>', 'Generated', 'The skeleton (squelette), server side'], ['<code>AddressBookPOAImpl</code>', '<b>Yours</b>', 'The servant: the code of the methods'], ['<code>ServerPOA</code>, <code>Client</code>', '<b>Yours</b>', 'The two programs']])}
<h4>The servant extends the generated skeleton</h4>
${code(`
public class AddressBookPOAImpl extends AddressBookPOA {
    private List<Contact> contacts = new ArrayList<>();

    public void add(Contact c) { contacts.add(c); }

    public void remove(String name) {
        contacts.removeIf(c -> c.name.equalsIgnoreCase(name));
    }
    public Contact[] list() { return contacts.toArray(new Contact[0]); }
    // get(String name): search and return the contact
}`)}
<p>The IDL type <code>sequence&lt;Contact&gt;</code> has become the Java array <code>Contact[]</code>.</p>
<h4>A sequence of sequences: the matrix service</h4>
${code(`
module MatrixApp {
    typedef sequence<long> Row;
    typedef sequence<Row> Matrix;          // int[][] in Java
    interface MatrixOps {
        Matrix add(in Matrix A, in Matrix B);
        Matrix multiply(in Matrix A, in Matrix B);
        Matrix transpose(in Matrix A);
        long trace(in Matrix A);           // sum of the diagonal
    };
};`)}`,
    hook: '<b>…POA</b> is generated, <b>…POAImpl</b> is yours. <b>Impl</b> = “I implement it”.' });

  put(6, 'rmi', { id: 'obj', t: 'What a distributed object must offer', pre: ['How does a program find a distributed object without knowing where it is?', ['Through a naming service', 'By scanning every machine', 'By asking the user for its IP'], 0],
    h: `<p>For the programmer, a distributed object should feel like any other object. Four things are expected:</p>
<ol><li><b>It looks normal.</b> You declare it and call its methods as usual, even if it is on another machine: <code>monObjet.uneMethode();</code></li><li><b>It is found without its location.</b> A naming service, a kind of directory, returns its address from a name.</li><li><b>It can be a parameter</b> of a local or a remote method.</li><li><b>It can be a result</b> of a method.</li></ol>
<h4>What the application needs</h4>
${tbl(['Need', 'Who answers it'], [['<b>Locate</b> remote objects', 'The RMI registry, or a reference received from another remote call'], ['<b>Communicate</b> with them', 'RMI handles it: the call looks like a normal Java call'], ['<b>Load class definitions</b> when needed', 'Classes can be served by a web server, in both directions']])}
<h4>Same machine or not</h4><p>RMI works between two JVMs on the <b>same machine</b> or on <b>different machines</b>. What matters is that there are two JVMs, so two separate memories.</p>`,
    hook: 'A distributed object is a <b>normal object with a long arm</b>: used here, living there.' });

  put(6, 'code', { id: 'steps', t: 'The ten steps, and what each machine needs', pre: ['Which program must already be running when the server calls Naming.rebind()?', ['rmiregistry', 'The client', 'The IDL compiler'], 0],
    h: `<ol><li>Define the remote <b>interface</b>.</li><li>Write the class that <b>implements</b> it.</li><li><b>Compile</b> this class.</li><li>Write the <b>server</b>.</li><li>Compile the server.</li><li>Create the stub with <b>rmic</b> (old versions only).</li><li>Start <b>rmiregistry</b>.</li><li>Start the <b>server</b>: it creates the objects and registers them.</li><li>Write the <b>client</b>.</li><li>Compile and <b>run</b> it.</li></ol>
<h4>Which file goes where</h4>
${tbl(['File', 'Client', 'Server'], [['<code>ReverseInterface</code>', 'Yes', 'Yes'], ['<code>Reverse</code> (implementation)', 'No', 'Yes'], ['<code>ReverseServer</code>', 'No', 'Yes'], ['<code>ReverseClient</code>', 'Yes', 'No'], ['<code>Reverse_Stub</code> (old versions)', 'Yes', 'Yes']])}
<h4>The commands</h4>
${code(`
javac *.java
rmiregistry &                 (Windows: start rmiregistry)
java ReverseServer
java ReverseClient Alice      ->  Reverse of Alice is ecilA`)}
<h4>The class behind UnicastRemoteObject</h4><p><code>RemoteServer</code> is an abstract class. <code>UnicastRemoteObject</code> extends it and is concrete. An instance lives on the server and is reachable through TCP/IP.</p>
<h4>When it does not work</h4>
${tbl(['Exception', 'Usual cause'], [['<code>ConnectException</code>: connection refused', 'The registry is not running, or the port is wrong'], ['<code>NotBoundException</code>', 'No object has this name in the registry: check the name on both sides'], ['<code>RemoteException</code>', 'The object no longer exists, or the marshalling failed']])}`,
    hook: 'The <b>interface</b> is the only file on both sides, because it is the contract.', real: 'Start rmiregistry from the folder that holds the compiled classes. Otherwise the server can fail with ClassNotFoundException.' });

  C(4).find(s => s.id === 'fail').h += `<h4>What can break? (TD1 Ex 5)</h4>${tbl(['Component', 'Failure', 'How to tolerate it'], [['Client process', 'It crashes', 'The server cleans the information it kept about this client'], ['Server process', 'It crashes', 'The client uses a timeout, then tells the user'], ['Communication software', 'A message is lost', 'Timeout and retry; the other processes continue'] ])}<p>These failures are generally <b>independent</b>. But one can cause another: a client that waits for ever for a dead server also fails.</p>`;

  /* ================= new questions ================= */
  const add = q => BANK.push(q);
  const M = (id, ch, lv, q, a, why, ...w) => add({ id, k: 'mcq', ch, lv, q, a, why, w });
  const T = (id, ch, lv, q, ok, why) => add({ id, k: 'tf', ch, lv, q, ok, why });
  const F = (id, ch, lv, q, why) => add({ id, k: 'fill', ch, lv, q, why });
  const O = (id, ch, lv, q, steps, why) => add({ id, k: 'order', ch, lv, q, steps, why });
  const P = (id, ch, lv, q, pairs, why) => add({ id, k: 'match', ch, lv, q, pairs, why });

  M('n1-1', 1, 1, 'In a 1-tier architecture…', 'interface, processing and data are on one machine', 'Nothing is separated, so no network is needed.', ['the processing is on an application server', 'That is 3-tier.'], ['the client holds only the interface', 'That is a 2-tier thin client.'], ['the data is copied on every node of the network', 'That describes replication, as in P2P.']);
  M('n1-2', 1, 3, 'On your phone you type http://localhost/dis to open the site of your PC. What happens?', 'The phone looks for a server on itself and fails', 'localhost is always the machine where you type it.', ['The page opens if both are on the same Wi-Fi', 'The network does not change the meaning of localhost.'], ['The router sends the request to the PC', 'The request never leaves the phone.'], ['The browser asks the DNS server for the PC', 'localhost is the loopback address, 127.0.0.1.']);
  F('n1-3', 1, 1, 'On Windows, the command {{ipconfig}} shows the IP address of the PC. Tomcat listens by default on port {{8080}}.', 'Apache uses 80, so its port can be left out of the URL. Tomcat’s cannot.');
  T('n1-4', 1, 2, 'Moving from Lab 1 Exercise 1 to Exercise 2 requires changing the HTML page.', false, 'Only the place of the browser and the address typed change.');
  T('n1-5', 1, 1, 'A thick client holds the interface and the processing.', true, 'And the server is only a database server.');
  M('n1-6', 1, 2, 'Which system supports operations, not management?', 'A system that records each bank transaction', 'Transaction processing runs the business day by day.', ['A dashboard that helps the director to decide', 'Decision support is management support.'], ['A tool that produces the yearly report', 'Producing reports is management support.'], ['A program that suggests where to open a branch', 'It helps someone decide: management support.']);

  M('n2-1', 2, 2, 'The phone 192.168.1.20 opens a page on the PC 192.168.1.10. In the response frame, the destination is…', '192.168.1.20', 'The response goes back to the client: source and destination are swapped.', ['192.168.1.10', 'This is the source, the server.'], ['127.0.0.1', 'Two machines talk here, so loopback is not used.'], ['255.255.255.255', 'This is broadcast. The response is for one client.']);
  M('n2-2', 2, 2, 'In the frame of an HTTP request, the port 80 is…', 'the destination port', 'The client contacts the service, which listens on port 80.', ['the source port', 'The client uses a free port, 1024 or above.'], ['the same on both sides', 'Only the server side is 80.'], ['written in the IP header', 'Ports belong to TCP, not to IP.']);
  O('n2-3', 2, 2, 'Put the layers of a captured HTTP frame in order, from the outside to the inside.', ['Ethernet', 'IP', 'TCP', 'HTTP'], 'Each layer is carried inside the one below it.');
  T('n2-4', 2, 2, 'The browser sends the GET request before the TCP connection is opened.', false, 'HTTP uses TCP: connection first, request second.');
  M('n2-5', 2, 1, 'Which header field of a request says what type of content the client accepts?', 'Accept', 'For example Accept: text/html.', ['Content-Length', 'It is the length of the body, in a response.'], ['Authorization', 'It identifies the client.'], ['Server', 'It is a response header: the name of the server.']);

  M('n3-1', 3, 2, 'To describe a communication protocol, you must give…', 'the format of the requests, the processing and the format of the replies', 'These three points answer question 1 of TD2 Ex 2.', ['the IP address and the port of the client', 'They are part of the connection, not of the messages.'], ['the list of primitives in the right order', 'That is the skeleton of the program.'], ['the programming language of both sides', 'A protocol is independent of the language.']);
  M('n3-2', 3, 2, 'Why does each command end with \\n?', 'Because TCP does not keep the limits between messages', 'Two messages can arrive together. The line break marks the end of each one.', ['Because TCP refuses messages without it', 'TCP carries any bytes.'], ['Because it closes the connection', 'close() does that.'], ['Because it makes the message faster', 'Speed has nothing to do with it.']);
  O('n3-3', 3, 2, 'The client computes 8 / 2. Put the exchange in order.', ['The client sends numb:8', 'The server stores a = 8 and replies OK', 'The client sends numb:2', 'The server stores b = 2 and replies OK', 'The client sends op:/', 'The server replies 4 and empties a and b'], 'One command, one reply, each time.');
  M('n3-4', 3, 2, 'In Java, what does in.readLine() return when the client has closed the connection?', 'null', 'So the loop tests (message = in.readLine()) != null.', ['An empty string', 'An empty string means that the client sent an empty line.'], ['−1', 'This is the read() of a byte stream.'], ['The word “exit”', 'Only if the client really sent it.']);
  P('n3-5', 3, 1, 'Match the Java line to its role.', [['new ServerSocket(5000)', 'Creates, binds and listens'], ['server.accept()', 'Waits and returns the client’s socket'], ['new Socket(host, 5000)', 'Creates and connects'], ['in.readLine()', 'Receives one line'], ['out.println(m)', 'Sends one line']], 'ServerSocket waits, Socket talks.');
  M('n3-6', 3, 3, 'Why write message.equalsIgnoreCase("exit") and not message == "exit"?', '== compares the references, not the text', 'Two strings with the same letters can be two different objects.', ['== is forbidden between strings', 'It compiles. It only gives the wrong answer.'], ['equalsIgnoreCase is faster', 'The reason is correctness, not speed.'], ['== also closes the socket', 'It has no effect on the socket.']);
  M('n3-7', 3, 3, 'A student writes worker.run() instead of worker.start(). What happens?', 'The clients are served one after the other', 'run() is an ordinary call: the main thread does the work itself.', ['The program does not compile', 'It compiles, which makes the mistake hard to see.'], ['Each client gets two threads', 'No new thread is created at all.'], ['The server closes after one client', 'It continues, but one client at a time.']);
  O('n3-8', 3, 2, 'Multi-client server with threads: put one turn of the loop in order.', ['The main thread waits in accept()', 'A client connects and accept() returns its socket', 'The main thread creates a thread with this socket', 'The main thread calls start()', 'The main thread returns to accept() while the worker talks'], 'The main thread never talks to a client.');
  T('n3-9', 3, 2, 'Two threads that modify the same list need synchronization.', true, 'They share the memory of the process, so an update can be lost.');
  F('n3-10', 3, 2, 'C: addr.sin_family = AF_INET; addr.sin_addr.s_addr = {{INADDR_ANY}}; addr.sin_port = {{htons}}(5002);', 'INADDR_ANY = every network card. htons = the port in network byte order.');
  M('n3-11', 3, 2, 'Why write buffer[n] = \'\\0\' after recv()?', 'recv() gives bytes and does not add the end of string', 'Without the zero, printf and strncmp read too far.', ['To tell the client that the message is read', 'Nothing is sent by this line.'], ['To empty the buffer', 'It writes one character, after the text.'], ['To close the socket', 'close() does that.']);
  F('n3-12', 3, 1, 'C: {{pthread_create}}(&tid, NULL, handle_client, fd); {{pthread_detach}}(tid);', 'Create the worker, then let it free its resources alone.');

  M('n4-1', 4, 2, 'Which .x declaration is right for a procedure that receives nothing and returns a text?', 'string HELLO(void) = 1;', 'It is the declaration of hello.x.', ['char *HELLO() = 1;', 'This is C. The .x language has the type string.'], ['void HELLO(string) = 1;', 'This one receives a text and returns nothing.'], ['string HELLO(void);', 'The procedure number is missing.']);
  M('n4-2', 4, 3, 'hello_1() returns char **. How do you print the message?', 'printf("%s\\n", *result);', 'result is a pointer to the string, so follow it once.', ['printf("%s\\n", result);', 'It prints the address zone, not the text.'], ['printf("%s\\n", &result);', 'It goes one level further away.'], ['printf("%d\\n", *result);', '%d is for an integer.']);
  F('n4-3', 4, 2, 'The procedure MUL of version 1 is called with {{mul_1}} on the client and written as {{mul_1_svc}} on the server.', 'Lower case, underscore, version number. Add _svc on the server.');
  O('n4-4', 4, 2, 'In a .x file, put the parts in the order you write them.', ['The struct that groups the parameters', 'program NAME {', 'version NAME {', 'The procedures with their numbers', '} = version number;', '} = program number;'], 'The numbers are closed from the inside out: procedure, version, program.');
  M('n4-5', 4, 2, 'In the generated skeleton, what chooses the procedure to run?', 'A switch on the procedure number of the request', 'switch (rqstp->rq_proc).', ['The name of the client program', 'The skeleton does not need it.'], ['The size of the parameters', 'Two procedures can have the same size.'], ['The port number', 'One port serves the whole program.']);
  P('n4-6', 4, 2, 'Match the function to its role.', [['clnt_create()', 'Finds the server and prepares the client'], ['clnt_call()', 'Sends the request and waits'], ['svc_getargs()', 'Unpacks the parameters'], ['svc_sendreply()', 'Sends the result back'], ['xdr_operands()', 'Converts the struct']], 'clnt on the client, svc on the server, xdr on both.');
  T('n4-7', 4, 1, 'You must edit add_clnt.c to add your server’s address.', false, 'Generated files are never edited. The address goes in clnt_create(), in your client.');
  M('n4-8', 4, 1, 'In the generated stub, a call without a reply is abandoned after…', '25 seconds', 'It is the default TIMEOUT. add_1() then returns NULL.', ['1 second', 'Too short for the default value.'], ['111 seconds', '111 is the port of the portmapper.'], ['never', 'A timeout always exists: the server may be dead.']);

  M('n4-9', 4, 2, 'Who converts the data between two machines that represent it differently?', 'With RPC the stubs, with sockets the programmer', 'The stubs use a common format (XDR in Sun RPC).', ['The network card, in both cases', 'It carries bytes and does not know their meaning.'], ['The portmapper, in both cases', 'It only gives a port number.'], ['With RPC the programmer, with sockets the stubs', 'It is the opposite. Sockets have no stubs.']);
  M('n4-10', 4, 2, 'You must send a video stream with full control of each message. Which is the better choice?', 'Sockets', 'Maximum control, custom protocol, continuous flow.', ['RPC', 'It is made for calls with a request and a response.'], ['rpcgen', 'It is a generator for RPC, not a way to communicate.'], ['The portmapper', 'It only finds a port.']);
  M('n4-11', 4, 2, 'TD1 Ex 5: which three components can fail in a remote invocation?', 'The client process, the server process and the communication software', 'Two programs, and what is between them.', ['The browser, the screen and the keyboard', 'The client is the program that calls, not necessarily a browser.'], ['The stub, the .x file and rpcgen', 'The .x file and rpcgen are not used during the call.'], ['The portmapper, the DNS and the router', 'The tutorial looks at the two processes and the communication between them.']);

  M('n5-1', 5, 2, 'What does a CORBA request contain?', 'The operation, the target object and the possible parameters', 'It is the definition of the slide.', ['The IP address, the port and the password', 'The client does not need to know the address.'], ['The IDL file and the source code', 'They are used before running, not in a request.'], ['The IOR, the ORB and the POA', 'Three CORBA terms, but not the content of a request.']);
  P('n5-2', 5, 2, 'Match the term to its definition.', [['Object reference', 'What the client manipulates'], ['Implementation object', 'Holds the code, on the server'], ['Interface', 'Set of operations of an object'], ['Signature', 'Name, parameters, result, exceptions'], ['Middleware', 'Software between client and server']], 'Reference on the client, implementation on the server.');
  F('n5-3', 5, 1, 'A CORBA application is a set of objects described by {{IDL}} interfaces and communicating through the CORBA {{bus}}.', 'It is the last definition of the slide.');
  T('n5-4', 5, 2, 'The object reference holds the code of the methods.', false, 'The implementation object, on the server, holds the code. The reference only points to it.');
  M('n5-5', 5, 2, 'AddressBookPOAImpl extends…', 'AddressBookPOA, the generated skeleton', 'So it receives the calls, and you add the real methods.', ['AddressBookHelper', 'The helper only gives narrow() and tools.'], ['_AddressBookStub', 'The stub is on the client side.'], ['UnicastRemoteObject', 'This is RMI, not CORBA.']);
  M('n5-6', 5, 2, 'Which file do you write yourself in Lab 3?', 'AddressBookPOAImpl.java', 'The servant is your code. The others come from the IDL.', ['AddressBookHelper.java', 'Generated by the IDL compiler.'], ['AddressBookPOA.java', 'Generated: it is the skeleton.'], ['_AddressBookStub.java', 'Generated: it is the client stub.']);
  F('n5-7', 5, 2, 'IDL: {{typedef}} {{sequence}}<Contact> ContactList; It becomes the Java array Contact[].', 'typedef gives a name to a type.');
  T('n5-8', 5, 3, 'The IDL type long becomes the Java type long.', false, 'It becomes int. An IDL long has 32 bits.');

  M('n6-1', 6, 1, 'Which is NOT expected from a distributed object?', 'That the caller knows the machine where it lives', 'On the contrary, a naming service finds it from a name.', ['That its methods are called like local ones', 'It is the first thing expected.'], ['That it can be a parameter of a method', 'Yes, local or remote.'], ['That it can be the result of a method', 'Yes, a call can return a distributed object.']);
  T('n6-2', 6, 2, 'RMI can be used between two JVMs on the same machine.', true, 'Same machine or different machines: what counts is two JVMs.');
  M('n6-3', 6, 2, 'How can a client get a remote reference, apart from the registry?', 'As the result of another remote call', 'Applications can pass and return remote references.', ['By compiling the server on its machine', 'It would create a local object.'], ['By reading the port 80 of the server', 'That is a web server.'], ['By running rmic', 'rmic generates stub classes, not references.']);
  O('n6-4', 6, 2, 'The steps of an RMI application: put them in order.', ['Define the remote interface', 'Write the class that implements it', 'Write the server', 'Compile', 'Start rmiregistry', 'Start the server', 'Run the client'], 'The registry comes before the server, the server before the client.');
  P('n6-5', 6, 2, 'Match the problem to its usual cause.', [['NotBoundException', 'The name is not in the registry'], ['ConnectException', 'The registry is not running'], ['ClassCastException on lookup', 'Cast to the implementation, not the interface']], 'The client only knows the interface, because it receives a stub.');
  T('n6-6', 6, 2, 'The client machine needs the implementation class Reverse.', false, 'It needs the interface and the client. The code stays on the server.');
  F('n6-7', 6, 2, 'UnicastRemoteObject is a concrete class that extends the abstract class {{RemoteServer}}. Its instances are reachable through {{TCP/IP|TCP}}.', 'Both are in the package java.rmi.server.');
  M('n6-8', 6, 3, 'Why does the client cast with (ReverseInterface) and not with (Reverse)?', 'lookup() returns a stub, which only implements the interface', 'The stub is not an instance of the class Reverse.', ['Because Reverse is abstract', 'It is a concrete class.'], ['Because the interface is faster', 'Speed is not the reason.'], ['Because Reverse is not Serializable', 'The object is not copied: a stub is sent.']);

  O('n6-9', 6, 2, 'Order these techniques from the lowest level to the most object-oriented and multi-language.', ['Sockets: messages', 'RPC: procedures', 'RMI: Java objects', 'CORBA: objects in any language'], 'Each step hides a little more of the network.');

  /* ================= three boxes for every lesson: easy | exam sentence | trap ================= */
  const B = {
    '1.is': ['Think of a school office. Papers arrive, are filed, organised, and given to the right person. The office (people, rules, cupboards, computers) is the information system. The computer is only one part of it.', 'An information system is an organised set of resources (data, procedures, hardware, software) used to acquire, store, structure and communicate information within an organisation.', 'Writing “an information system is a computer system”. Always start with “organised set of resources”.'],
    '1.fn': ['Imagine a shop that opens branches in ten cities. The branches must talk to each other, keep the same prices, continue if one burns down, and stay fast with more customers. Each wish is one function of the list.', 'Scalability: performance stays guaranteed when the number of sites, users and processes, the distance, the data volume or the frequency of interactions increases.', 'Giving a list of words without their meaning. One short explanation for each function earns the mark.'],
    '1.central': ['One teacher, one classroom, one clock on the wall. Everyone sees the same thing at the same time. A distributed system is several classrooms with no common clock: to know what happens next door, you must send a message.', 'A centralised system has its components on one site: one processor (common clock), one main memory (common address space) and one operating system that manages the resources.', 'Thinking that “centralised” means “one user”. Many users can share one central machine.'],
    '1.tier1': ['Cook and eat at home: 1-tier. Go to a restaurant: now the kitchen and the customer are in two places, and someone must carry the order.', 'In a 1-tier architecture, the interface, the processing and the data are on the same machine. In Exercise 2, the browser is on another machine, so it becomes a client-server architecture over a network.', 'Leaving localhost in the address when you use another device, or forgetting :8080 with Tomcat.'],
    '1.cs': ['Thick client: you cook at your table and only fetch the ingredients. Thin client: you order and the kitchen does everything. 3-tier: a waiter and a cook stand between you and the store room.', 'In 3-tier, the workstation holds the interface and part of the processing, the application server handles the rest of the processing, and the data server manages access to the data.', 'Forgetting to say where the processing is. It is the only difference between thick and thin.'],
    '1.p2p': ['P2P is friends sharing their notes: free, but if a friend sleeps, no notes, and a friend can change them. The cloud is a photocopy shop: always open, and you pay for what you use.', 'Replication improves availability, because all copies are unlikely to be offline together. It does not guarantee integrity: a secure hash is needed to check the data received.', 'Saying that the cloud is a new architecture. It is client-server. The new part is the business model.'],
    '1.ip': ['The address brings the letter to the building. The port brings it to the right door. The class tells you which part of the address is the street and which part is the house.', '172.16.4.9 is a class B address, because its first byte is between 128 and 191. Its first two bytes identify the network, the last two identify the host.', 'Putting 127 in class A or B. 127.0.0.1 is the loopback address, outside the ranges of the table.'],
    '1.route': ['You ask someone in the street for a small village. They do not know it, but say “go to the station, they will know”. That is a default route.', 'A router does not know every destination. It sends unknown packets to a default gateway that has more complete tables, until one router has a specific entry.', 'Mixing up RIP and OSPF. RIP counts hops. OSPF looks for the shortest and fastest routes.'],
    '2.http': ['The browser is a customer who asks, the server is a shopkeeper who answers. The shopkeeper never speaks first.', 'HTTP is a communication protocol between a client (the browser) and a web server. It transfers files located by a URL, in two steps: request, then response.', 'Confusing HTTP (the protocol), HTML (the page) and URL (the address). They are three different things.'],
    '2.req': ['A request is an order form. First line: what you want. Then the details. Then an empty line, and maybe a parcel attached (the body).', 'An HTTP request has a request line (method, URL, version), header fields, an empty line and an optional body.', 'Forgetting the empty line, or giving a GET a body full of data. Data is sent with POST.'],
    '2.res': ['The code is the face of the shopkeeper before he speaks. 2xx: smile. 3xx: “go to the other shop”. 4xx: “you made a mistake”.', 'An HTTP response has a status line (version, code, explanation), header fields, an empty line and the body, which contains the requested document.', 'Saying that 404 means the server is down. The server is working and answering: it did not find the page.'],
    '2.url': ['A URL is like “by car, to 12 Didouche Street, third floor, office 5”: how, where, and what exactly.', 'A URL is not fully location transparent: it contains the name of the host, so moving the resource breaks the link. The DNS name does hide the IP address.', 'Putting the port in the path. The port belongs to the host part, after the colon.'],
    '2.apps': ['The post office. You drop your letter at your post office (SMTP), offices pass it on, and the receiver picks it up at his own (POP or IMAP).', 'Email: the user agent is a client of an SMTP server to send, and a client of a POP or IMAP server to read. SMTP servers forward the messages to one another.', 'Saying that SMTP is used to read mail. It sends and forwards.'],
    '2.layers': ['Each layer puts the message in a new envelope and writes only what it needs on it. At arrival, the envelopes are opened in reverse order.', 'UDP exists because IP only delivers to a machine. UDP adds port numbers, so the datagram reaches the right process, and a checksum.', 'Answering “UDP is faster than IP”. The reason is the port, not the speed.'],
    '2.wire': ['Wireshark is a camera on the road. You see each car pass, with the address it comes from and the one it goes to.', 'In the request, the source is the client and the destination is the server on port 80. In the response, source and destination are swapped.', 'Saying that both ports are 80. The client uses a free port of 1024 or more.'],
    '3.sock': ['A socket is a phone socket in the wall. Alone it does nothing. You must know the number to call, and the other side must have one too.', 'A socket is a communication point through which a process can send or receive data. The connected mode uses TCP, the connectionless mode uses UDP.', 'Saying that a socket is a protocol. It is an end point that uses a protocol.'],
    '3.tcp': ['A call centre. Buy a phone (socket), get a number (bind), switch on the line (listen), pick up (accept). The customer only buys a phone and dials (connect).', 'Server: socket, bind, listen, accept, read/write, close. Client: socket, connect, write/read, close.', 'Reading or writing on the listening socket. The data goes through the new socket returned by accept().'],
    '3.prim': ['Learn each primitive as an answer to a question. Who am I? bind. Am I open? listen. Who is there? accept. Where are you? connect.', 'accept() waits for a connection request, then returns the descriptor of a new service socket, or −1 if it fails.', 'Giving only the name of the primitive. The question asks for its role, so say what it does and what it returns.'],
    '3.udp': ['Sending postcards. No call before, the address is on each card, and some cards get lost.', 'In connectionless mode, the server does socket, bind, recvfrom, sendto. No connection is required, so listen, accept and connect disappear.', 'Writing listen() or accept() in a UDP server.'],
    '3.proto': ['Before writing a letter to a friend abroad, you agree on the language. A protocol is that agreement.', 'Each command is a line type:value ending with \\n. numb stores an operand and the reply is OK. op computes, replies the result and empties a and b, or replies ERROR.', 'Forgetting the errors. Always say what happens with a division by zero and with a missing operand.'],
    '3.java': ['ServerSocket is the receptionist, who only welcomes people. Socket is the conversation with one person.', 'ServerSocket server = new ServerSocket(5000); Socket client = server.accept(); then a BufferedReader to read and a PrintWriter with autoflush to write.', 'Forgetting true in new PrintWriter(…, true), or using print() instead of println(). The other side then waits forever in readLine().'],
    '3.multi': ['One cashier, one customer at a time. To serve ten people together, hire ten cashiers: either complete new shops (processes), or cashiers in the same shop (threads).', 'A first process supervises the connection requests. For each accepted connection, it creates a communication process that handles this client until the end.', 'Creating the child before accept(). First accept, then create the worker for that client.'],
    '3.thr': ['The boss stays at the door. Each guest gets a personal waiter. If the boss serves a guest himself, the queue grows behind him.', 'For every accepted connection, the server starts a new thread that manages the exchange with this client, and the main thread returns to accept().', 'Calling run() instead of start(), or join() inside the loop. Both make the server sequential again.'],
    '3.cserv': ['Java is an automatic car, C is a manual one. The road is the same, but you change the gears yourself.', 'addr.sin_family = AF_INET; addr.sin_addr.s_addr = INADDR_ANY; addr.sin_port = htons(5002); then bind(), listen() and a loop on accept().', 'Forgetting htons(), or giving &client directly to the threads.'],
    '3.sched': ['A pizzeria with one phone line and two ovens. If the person who answers waits in front of the oven, the second oven stays cold. Answer, give the order, and pick up the phone again.', 'Parallelism is possible because the main server creates one communication process per client and returns to accept(). Two secondary servers can then work at the same time.', 'Drawing two boxes one after the other. To prove parallelism, the compile boxes must overlap in time.'],
    '4.what': ['Calling a colleague in another office to do a calculation. You ask, you wait, you get the number. But the line can be cut, which never happens when you do it yourself.', 'RPC is an inter-process communication technique for client-server applications: a program calls a procedure that runs on another machine as if it were local.', 'Saying that a remote call is the same as a local call. It looks the same, but the network can fail and the two sides can fail independently.'],
    '4.stub': ['Two interpreters. The first speaks for the absent partner on your side, translates and sends. The second does the same on the other side. The two bosses never notice the distance.', 'The client stub represents the server on the client site: it receives the local call, packs the parameters, sends the request, waits, unpacks the result and returns it to the caller.', 'Swapping the two. The stub is on the client and represents the server. The skeleton is on the server and represents the client.'],
    '4.impl': ['To use a neighbour’s oven: bring the oven home (migration), share one kitchen (shared memory), send a dish and wait for it to come back (messages), or pass it through a hatch in the wall (lightweight).', 'By asynchronous messages, at least two messages are exchanged: a request and a response.', 'Confusing shared memory and lightweight RPC. In lightweight RPC, only a memory segment for the parameters is shared.'],
    '4.bind': ['The directory is a phone book for everybody. The portmapper is the reception desk of one building: you know the building, you ask for the room.', 'When the server machine is known, the service registers its port with the portmapper. The client asks the portmapper, on the fixed port 111, then contacts the service.', 'Saying that the portmapper transfers the calls. It only gives the port. The client then talks to the service directly.'],
    '4.dev': ['You write the contract, and a machine writes the two interpreters for you.', 'Write the .x file, run rpcgen, write the server procedures, write the client, compile both, start the server, run the client.', 'Forgetting that rpcgen generates the stub AND the skeleton. You write only the .x file, the procedures and the client.'],
    '4.xfile': ['The .x file is a menu: the name of the restaurant (program), the edition of the menu (version), and the numbered dishes (procedures).', 'program COMP_PROG { version COMP_VERS { int ADD(operands) = 1; } = 1; } = 0x20000002;', 'Forgetting one of the three numbers or a semicolon after a closing brace.'],
    '4.code': ['The procedure works like a cook who knows nothing about the delivery. He cooks. The skeleton delivers.', 'The result is declared static because the skeleton reads it after the procedure has returned. The procedure returns a pointer to it.', 'Using *result without testing NULL first. A NULL result means that the call failed.'],
    '4.gen': ['The stub fills in a form and posts it. The skeleton opens the envelope, reads the number of the service, and calls the right office.', 'The skeleton reads the procedure number, unpacks the parameters with svc_getargs(), calls the procedure and sends the result with svc_sendreply().', 'Editing a generated file. The next rpcgen erases your changes.'],
    '4.fail': ['You send “transfer 100 €” and hear nothing. Was the message lost, or only the answer? If you repeat it, the money may leave twice.', 'A procedure is idempotent if running it several times has the same effect as running it once. With at-least-once semantics, procedures should be idempotent.', 'Concluding from a timeout that the procedure was not executed. The client cannot know.'],
    '4.vs': ['With sockets you write and post each letter. With RPC you have a secretary who does it.', 'With sockets, the programmer defines the message format and converts the data. With RPC, the programmer calls a procedure and the stubs do the rest.', 'Saying that RPC replaces sockets. RPC is built on them.'],
    '5.why': ['Offices that speak ten languages need one common contract language and one interpreter. CORBA gives both: IDL and the ORB.', 'CORBA is a standard of the OMG that lets distributed objects communicate, whatever their programming language and operating system.', 'Presenting CORBA as a language or a program. It is a standard, an architecture.'],
    '5.broker': ['An estate agent. You do not know the owner, the owner does not know you. The agent knows both, and you can change flats without learning a new address.', 'The client asks the broker to run a method on an object. The broker identifies a server able to provide the service and forwards the request.', 'Forgetting the consequence of isolation: new clients and servers can be added without modifying the existing ones.'],
    '5.oma': ['A city. The ORB is the road network, the services are water and electricity, the facilities are shops, and the application objects are your own house.', 'The ORB manages object location and naming, parameter packing and unpacking, method invocation and exceptions.', 'Mixing the two groups. CorbaServices are about objects (naming, life cycle). CorbaFacilities are high level (printing, databases).'],
    '5.arch': ['Follow one request like a parcel: client, stub, bus, adapter, skeleton, implementation. Then back.', 'The stub packs the request, the ORB carries it, the object adapter activates the target object, and the skeleton calls the implementation code.', 'Forgetting the role of the adapter. It links the CORBA object to its implementation in memory.'],
    '5.vocab': ['The reference is a phone number, the interface is the list of questions you may ask, and the implementation is the person who answers.', 'A request contains the operation to execute, the target object and the possible parameters.', 'Confusing interface and implementation. The interface says what, the implementation says how.'],
    '5.idl': ['IDL is a contract: it says what is offered, never how it is done.', 'IDL describes the interfaces of objects. It is a pivot language, independent of any programming language, and it is used to generate the program skeletons.', 'Writing code inside the operations, or forgetting in / out / inout and the semicolon after the closing brace.'],
    '5.servant': ['The IDL compiler builds the shop, the counter and the phone line. You only have to be the shopkeeper.', 'The servant AddressBookPOAImpl extends the generated class AddressBookPOA and implements the operations defined in the IDL.', 'Saying that the stub is on the server. _AddressBookStub is on the client, AddressBookPOA on the server.'],
    '5.prog': ['The server opens the shop: switch on the light (init), hire the shopkeeper (create), put his name on the door (register), wait for customers (run).', 'orb.run() puts the server in a waiting loop for client requests. Without it, the program ends and the object is no longer reachable.', 'Saying that resolve() creates the object. It only returns a reference to an object that already exists.'],
    '6.rmi': ['RPC is calling a service number. RMI is calling a particular person, who has a memory and several skills.', 'RMI lets a Java object in one JVM invoke methods on an object in another JVM. It is the object-oriented equivalent of RPC.', 'Forgetting the limit: RMI is Java only. For several languages, the answer is CORBA.'],
    '6.obj': ['Use a printer on the network: you press Print as if it were on your desk, and you chose it by its name.', 'A distributed object is used like a local object, is found by its name through a naming service, and can be the parameter or the result of a method.', 'Thinking that RMI needs two machines. Two JVMs are enough.'],
    '6.reg': ['The registry is a coat check. The server leaves an object with a name on the ticket. The client shows the name and gets it back, or rather a remote control for it.', 'The server binds a name to its remote object with Naming.rebind(). The client looks up the object by its name with Naming.lookup() and receives a stub.', 'Saying that the registry runs the methods. After lookup(), the client talks to the server through the stub.'],
    '6.layers': ['Same path as RPC, one more floor. The remote reference layer knows which object is meant.', 'The stub opens a connection, marshals the parameters, waits for the result, unmarshals the value or the exception and returns it to the caller.', 'Presenting the skeleton as always generated. Since Java 1.2, generic code replaces it.'],
    '6.pass': ['Copy: you give a photocopy, and your original does not change. Reference: you give a remote control, and the real television reacts.', 'Serializable objects are passed by copy. Remote objects are passed by reference: RMI sends a stub.', 'Expecting your local object to change after the call. The server modified its own copy.'],
    '6.code': ['Four roles: the contract, the one who does the work, the one who opens the shop, and the customer.', 'public interface ReverseInterface extends Remote { String reverseString(String s) throws RemoteException; }', 'Forgetting throws RemoteException on a method or on the constructor of the implementation.'],
    '6.steps': ['Turn on the switchboard (registry), then connect the service (server), then call (client).', 'Write the interface, implement it, write the server, compile, start rmiregistry, start the server, then write, compile and run the client.', 'Starting the server before rmiregistry. Naming.rebind() then fails with “connection refused”.'],
    '6.cmp': ['Four ways to get a coffee: make it (sockets), order by phone (RPC), use an agency that speaks every language (CORBA), or ask a friend who speaks Java (RMI).', 'Sockets exchange messages, RPC calls procedures, CORBA calls objects in any language, RMI calls Java objects.', 'Comparing only the names. Give at least the unit exchanged, the languages and how the server is found.']
  };
  for (const c of COURSE) for (const s of c.secs) { const b = B[c.id + '.' + s.id]; if (b) [s.easy, s.exam, s.trap] = b; }

  /* ================= the lesson of each question ================= */
  const L = {
    '1.is': 'm1-1 m1-2 f1-1 n1-6', '1.fn': 'm1-3 m1-4 p1-1', '1.central': 'm1-5 m1-6 t1-1', '1.tier1': 'n1-1 n1-2 n1-3 n1-4', '1.cs': 'm1-7 m1-8 n1-5 m1-9 m1-10 m1-11 m1-12 t1-2', '1.p2p': 'm1-13 m1-14 m1-15 t1-3', '1.ip': 'm1-16 m1-17 m1-18 f1-2 m1-19 t1-4 m1-20 f1-3 m1-21 p1-2', '1.route': 'm1-22 m1-23 t1-5 f1-4',
    '2.http': 'm2-1 t2-1 f2-4', '2.req': 'm2-2 m2-3 m2-4 m2-5 n2-5 f2-1 f2-2', '2.res': 'm2-6 m2-7 m2-8 m2-9 m2-10 m2-11 t2-2 f2-3 p2-1', '2.url': 'm2-12 m2-13 m2-14 m2-15 t2-3 o2-1', '2.apps': 'm2-16 m2-17 m2-18 t2-4 p2-2', '2.layers': 'm2-19 m2-20 m2-21', '2.wire': 'n2-1 n2-2 n2-3 n2-4',
    '3.sock': 'm3-1 m3-2 t3-1 t3-5', '3.tcp': 'm3-3 m3-4 m3-5 t3-2 f3-1 o3-1 o3-2', '3.prim': 'm3-6 m3-7 t3-3 f3-2 f3-9 p3-1', '3.udp': 'm3-8 m3-9 f3-3', '3.proto': 'n3-1 n3-2 t3-4 m3-23 m3-24 m3-25 n3-3', '3.java': 'm3-11 f3-5 f3-6 f3-7 m3-12 m3-13 n3-4 n3-6 n3-5 m3-26', '3.multi': 'm3-15 m3-18 m3-19 f3-4 o3-3', '3.thr': 'm3-14 f3-8 n3-7 n3-9 n3-8', '3.cserv': 'm3-10 n3-10 n3-11 m3-16 m3-17 n3-12 p3-2', '3.sched': 'm3-20 m3-21 m3-22 t3-6 o3-4',
    '4.what': 'm4-1 m4-2 m4-23', '4.stub': 'm4-3 m4-4 m4-5 m4-6 f4-1 f4-2 o4-1', '4.impl': 'm4-7 p4-2', '4.bind': 'm4-8 m4-9 m4-10 o4-3', '4.dev': 'm4-11 t4-1 f4-3 p4-1 o4-2', '4.xfile': 'm4-15 m4-13 m4-12 n4-1 n4-2 n4-3 n4-4', '4.code': 'm4-14 m4-16 m4-17 m4-18 m4-19 t4-3 f4-4', '4.gen': 'n4-5 n4-6 n4-7 n4-8', '4.fail': 'n4-11 m4-20 m4-21 m4-22 t4-4 f4-5', '4.vs': 't4-2 n4-9 n4-10',
    '5.why': 'm5-1 m5-2 m5-3 t5-2 f5-4', '5.broker': 'm5-4 t5-1 t5-3 t5-4', '5.oma': 'm5-5 m5-6 m5-7 f5-1 p5-2', '5.arch': 'm5-13 m5-14 o5-3', '5.vocab': 'n5-1 n5-2 n5-3 n5-4', '5.idl': 'm5-8 m5-9 m5-10 m5-11 f5-3 n5-8', '5.servant': 'n5-5 n5-6 n5-7 m5-12 m5-20 m5-21', '5.prog': 'm5-15 m5-16 m5-17 m5-18 m5-19 f5-2 p5-1 o5-1 o5-2',
    '6.rmi': 'm6-1 m6-2 t6-1', '6.obj': 'n6-1 n6-2 n6-3', '6.reg': 'm6-3 m6-4 m6-5 m6-6 t6-4', '6.layers': 'm6-12 m6-13 m6-14 t6-3 o6-2', '6.pass': 'm6-10 m6-11 f6-4', '6.code': 'm6-7 m6-8 m6-9 m6-16 m6-17 t6-2 f6-1 f6-2 f6-3 n6-8', '6.steps': 'm6-15 n6-4 n6-5 n6-6 n6-7 o6-1 p6-2', '6.cmp': 'm6-18 p6-1 n6-9'
  };
  return Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.split(' ')]));
})();
