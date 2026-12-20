/* Tutorials. src: 'teacher' = from the official solution PDF, 'class' = solution done in class, 'mine' = no teacher solution found, written from the slides. */
const TDS = [
{ id: 'td1', t: 'Tutorial 1', sub: 'Architectures of DIS and the HTTP protocol', ex: [
 { n: 1, t: 'Client-server architecture of Internet applications', src: 'teacher', ch: 1, fig: 'webarch', st: '<p>Describe and illustrate the client-server architecture of one or more major Internet applications (for example the Web, Email or Netnews).</p>',
   hints: ['For each application, ask: who is the client, who is the server, which protocol is between them?', 'Web: Browser, DNS server, Web server, sometimes a proxy.', 'Email has two phases: sending (SMTP) and reading (POP or IMAP).'],
   sol: `<h4>Web</h4><ul><li>Browsers are clients of <b>DNS servers</b> and of <b>Web servers</b> (HTTP).</li><li>Some intranets interpose a <b>proxy server</b>. On the client’s site it reduces network delays and traffic. On the server’s site it forms a security checkpoint and reduces the load on the server.</li></ul>
<h4>Email, sending</h4><ul><li>The user agent is a client of a local <b>SMTP</b> server and passes each outgoing message to it.</li><li>The SMTP server uses mail routing tables and forwards the message to the next SMTP server, and so on, until the domain name matches the local domain. Then it stores the message in a <b>mailbox file</b>.</li></ul>
<h4>Email, reading</h4><ul><li>The user agent is a client of the local file server (it reads the mailbox file directly), or of a <b>POP</b> or <b>IMAP</b> server, designed for access over wide areas and slow connections.</li></ul>
<h4>Netnews</h4><ul><li>The user agent is a client of a local <b>NNTP</b> server. Each article gets a unique identifier.</li><li>Each NNTP server has a list of servers for which it is a newsfeed, contacts them periodically and exchanges the new articles. There must be a path of newsfeeds that reaches every server.</li></ul>`,
   why: 'The marker looks for three things for each application: client, server, protocol. Draw one box per program and write the protocol on the arrow.', gaps: 'The Web: the browser is a client of the {{DNS}} server and of the {{Web}} server. Email: we send with {{SMTP}} and we read with {{POP}} or {{IMAP}}. Netnews uses {{NNTP}}.' },
 { n: 2, t: 'Three-tier car hire company', src: 'teacher', ch: 1, fig: 'tiers', st: '<p>Consider a hypothetical car hire company and sketch out a three-tier solution to the provision of their underlying distributed car hire service. Use this to illustrate the benefits and drawbacks of a three-tier solution considering issues such as performance, scalability, dealing with failure and also maintaining the software over time.</p>',
   hints: ['Name the three tiers: presentation logic, application logic, data logic.', 'Then answer the four words of the question one by one: performance, scalability, failure, maintenance.', 'Performance has two sides: more latency, but the load is spread.'],
   sol: `<h4>The three tiers</h4><ul><li><b>Presentation logic</b>: a Web front-end, the user interface of the car hire service.</li><li><b>Application logic</b>: the middle tier, the core operations: locate a make and model, check availability and price, get a quote, purchase a car.</li><li><b>Data logic</b>: a database with all the persistent data of the stock.</li></ul>
<table class="stack"><thead><tr><th>Issue</th><th>Benefit</th><th>Drawback</th></tr></thead><tbody><tr><td>Performance</td><td>The load is spread over three machines</td><td>Extra latency: interface → middle tier → database and back</td></tr><tr><td>Scalability</td><td>May scale better, and replication can improve it</td><td></td></tr><tr><td>Failure</td><td></td><td>One more element, so a higher probability of failure, and harder cases (middle tier alive, database down)</td></tr><tr><td>Maintenance</td><td>Much better: separation of concerns, the middle tier contains only application logic</td><td></td></tr></tbody></table>`,
   why: 'The question gives you the plan. Four issues = four short paragraphs. A student who only draws the tiers loses most of the marks.' },
 { n: 3, t: 'Peer-to-peer: availability, security, replication', src: 'teacher', ch: 1, fig: 'p2p', st: '<p>The host computers used in peer-to-peer systems are often simply desktop computers in users’ offices or homes. What are the implications of this for the availability and security of any shared data objects that they hold and to what extent can any weaknesses be overcome through the use of replication?</p>',
   hints: ['Availability: when is a home computer reachable?', 'Security: who controls the disk of a peer? Do you know this person?', 'Replication answers availability. For integrity, think of a hash.'],
   sol: `<h4>Problems</h4><ul><li>People turn their desktops off when they do not use them, or when they travel.</li><li>Owners are unknown to the other participants, so their trustworthiness is unknown. An owner has total control over the data and may change or delete it.</li><li>The network connections of the peers are exposed to attack, including denial of service.</li></ul><p>The importance depends on the application: small for music downloading, essential for file storage, where availability and integrity are all-important.</p>
<h4>Solutions</h4><ul><li><b>Replication</b>: if replicas are widespread and numerous, the probability that all are unavailable at once becomes negligible. For integrity, the hosts can reach a consensus, for example by exchanging and comparing hashes.</li><li><b>Secure hash identifiers</b> (for data that does not change): the identifier is derived from the hash of the object; the client recomputes the hash on arrival and compares.</li></ul>`,
   why: 'Structure: problem → does it matter? → solution → limit. Saying “replication solves everything” is the classic mistake: it solves availability, not trust.' },
 { n: 4, t: 'Cloud versus client-server', src: 'teacher', ch: 1, st: '<ol><li>Compare and contrast cloud computing with more traditional client-server computing.</li><li>What is novel about cloud computing as a concept?</li></ol>',
   hints: ['Define the cloud with two ideas first.', 'Which of the two ideas already exists in client-server?', 'Is the novelty in the architecture or in the way you pay?'],
   sol: `<p>Cloud computing is defined by: (1) supporting <b>Internet-based services</b> (application, storage, computing), where everything is a service; (2) <b>dispensing with local</b> data storage or application software.</p><ul><li>(1) is completely consistent with client-server. Client-server concepts support the implementation of the cloud.</li><li>(2) is the key element: a world where you do without local services. This ambition may or may not exist in client-server.</li></ul><p><b>Novelty:</b> computing seen as a <b>utility</b>, with new business models where services are <b>rented rather than owned</b>: more flexible and elastic.</p><p>In short: partially a technical innovation, largely a <b>business innovation</b>.</p>`,
   why: 'In class he rejected “cloud is automated, client-server is manual”. The architecture is the same; the browser is the client and the data center is the server.', },
 { n: 5, t: 'Failures of a remote invocation', src: 'teacher', ch: 4, fig: 'lost', st: '<ol><li>List the three main software components that may fail when a client process invokes a method in a server object, giving an example of a failure in each case.</li><li>To what extent are these failures independent of one another?</li><li>Suggest how the components can be made to tolerate one another’s failures.</li></ol>',
   hints: ['Two programs and what is between them.', 'Give one example where one failure causes another.', 'What should the client do if no reply comes?'],
   sol: `<h4>1. Components</h4><ol><li>The <b>client process</b>: it may crash.</li><li>The <b>server process</b>: it may crash.</li><li>The <b>communication software</b>: a message may fail to arrive.</li></ol>
<h4>2. Independence</h4><p>Failures are generally caused <b>independently</b>. Dependent examples: the loss of a message makes the client or server crash; a server crash looks to the client like a missing reply and may cause it to fail; clients that crash cause problems for the server; a process crash causes a failure in the communication software.</p>
<h4>3. Tolerance</h4><ul><li><b>Client</b>: tolerate a missing reply. Use a <b>timeout</b>, then tell the user that the server cannot be contacted.</li><li><b>Server</b>: a simple server waits, executes and replies, so it should be immune to lost messages. If it stores information about its clients, it must clean up after clients that crashed silently.</li><li><b>Communication software</b>: the failure of one process must not disturb the communication between the surviving ones.</li></ul>`,
   why: 'In class a student answered “browser” for the client. He corrected: in RPC/RMI the client is the <b>program we wrote</b>, the server is the program that holds the method.', },
 { n: 6, t: 'Protocol layers, UDP and TCP', src: 'teacher', ch: 2, fig: 'layers', st: '<ol><li>Make a table describing the work done by the software in each protocol layer when Internet applications and the TCP/IP suite are implemented over an Ethernet.</li><li>What is the main difference between UDP and TCP?</li><li>Why does UDP exist? Couldn’t IP have been used instead to provide data transfer?</li></ol>',
   hints: ['Go from the top: application, transport, network, data link, physical.', 'Telephone or postcard?', 'IP knows machines. What does a program need in addition?'],
   sol: `<table class="stack"><thead><tr><th>Layer</th><th>Description</th><th>Examples</th></tr></thead><tbody><tr><td>Application</td><td>Protocols that meet the communication requirements of specific applications, often defining the interface to a service. Network representation independent of individual computers. Encryption.</td><td>HTTP, FTP, SMTP, CORBA IIOP, Secure Sockets Layer, CORBA Data Rep</td></tr><tr><td>Transport</td><td>UDP: checksum validation, delivery to process ports. TCP: segmentation, flow control, acknowledgement and reliable delivery.</td><td>TCP, UDP</td></tr><tr><td>Network</td><td>IP addresses translated to Ethernet addresses (using ARP). IP packets segmented into Ether packets.</td><td>IP</td></tr><tr><td>Data link</td><td>Ethernet CSMA/CD mechanism</td><td>Ethernet MAC layer</td></tr><tr><td>Physical</td><td>Various Ethernet transmission standards</td><td>Ethernet base-band signalling</td></tr></tbody></table><p class="note">The table is from the official solution. Questions 2 and 3 are not answered there; the answers below come from the slides.</p><p><b>2.</b> TCP is connection-oriented and reliable: acknowledgement, order, flow control. UDP is connectionless: fast, no guarantee of delivery or order.</p><p><b>3.</b> IP delivers packets to a <b>host</b>, not to a program. UDP adds <b>port numbers</b>, so the data reaches the right process, and a checksum. It remains light, for applications that do not want the cost of a TCP connection.</p>`,
   why: 'Question 3 is a trap. “Because UDP is fast” is not an answer: IP is even lighter. The answer is the port numbers.' },
 { n: 7, t: 'Anatomy of a URL', src: 'mine', ch: 2, fig: 'url', st: '<ol><li>Give an example of an HTTP URL.</li><li>List the three main components of an HTTP URL, how their boundaries are denoted, and illustrate each with your example.</li><li>How transparent is a URL with respect to location?</li></ol>',
   hints: ['Protocol, host, path.', 'Look at the characters “:”, “//” and “/”.', 'What happens if the file moves to another server? And if the server changes its IP?'],
   sol: `<p><b>1.</b> <code>http://www.univ-alger.dz:80/dis/index.html</code></p><p><b>2.</b></p><ul><li><b>Protocol</b>: <code>http</code>, ended by <code>:</code></li><li><b>Host</b>: <code>www.univ-alger.dz</code>, between <code>//</code> and the next <code>/</code>. It may contain a port after <code>:</code> (80 by default)</li><li><b>Path</b>: <code>/dis/index.html</code>, from the first single <code>/</code></li></ul><p><b>3.</b> Not fully transparent. The URL contains the name of the host, so if the resource moves to another host or directory the URL is no longer valid. It is partially transparent: the DNS name hides the IP address, so the server machine can change address without changing the URL.</p>`,
   why: 'The official solution PDF jumps from Exercise 6 to Exercise 8, so this answer is mine.' },
 { n: 8, t: 'The Web as resource sharing', src: 'teacher', ch: 2, st: '<ol><li>Use the World Wide Web as an example to illustrate the concept of resource sharing, client and server.</li><li>What are the advantages and disadvantages of HTML, URLs and HTTP as core technologies for information browsing?</li><li>Are any of these technologies suitable as a basis for client-server computing in general?</li></ol>',
   hints: ['What is the shared resource? Who manages it?', 'One + and one − for each of the three technologies.', 'Yes, with two exceptions.'],
   sol: `<p><b>1.</b> Web pages are shared resources, managed by Web servers. The browser is a client program on the user’s computer. The Web server accesses local files containing the pages and supplies them to the browsers.</p><p><b>2.</b></p><table class="stack"><thead><tr><th></th><th>Advantage</th><th>Disadvantage</th></tr></thead><tbody><tr><td>HTML</td><td>Straightforward to parse and render</td><td>Confuses presentation with the underlying data</td></tr><tr><td>URL</td><td>Efficient resource locator</td><td>Not rich enough as a link: may point to a moved or destroyed resource; granularity too coarse (a whole resource)</td></tr><tr><td>HTTP</td><td>Simple, small footprint, many types of content and services</td><td>Verbose, so inefficient for small amounts of data</td></tr></tbody></table><p><b>3.</b> HTTP and URLs are acceptable as a basis, except that (a) there is no strong type-checking, and (b) there is the inefficiency already mentioned.</p>`,
   why: 'A table gives you six answers in one glance. Do it on paper too.' },
 { n: 9, t: 'Routing when the table is incomplete', src: 'teacher', ch: 1, st: '<p>The Internet is far too large for any router to hold routing information for all destinations. How does the Internet routing scheme deal with this issue?</p>',
   hints: ['What do you do when you do not know the way? You ask someone who knows more.', 'The key word is “default”.'],
   sol: `<p>If a router does not find the network id of a destination address in its routing table, it sends the packet to a <b>default address</b>: an adjacent gateway or router responsible for packets without routing information. Each router’s default address carries such packets toward a router with <b>more complete</b> routing information, until one has a <b>specific entry</b> for the network id.</p>`,
   why: 'Three key words: network id, default address, more complete routing information.' }
]},
{ id: 'td2', t: 'Tutorial 2', sub: 'Sockets', star: 1, ex: [
 { n: 1, t: 'Stream socket diagram and primitives', src: 'teacher', ch: 3, fig: 'tcp', st: '<ol><li>Give the general communication diagram for a stream socket.</li><li>Explain the role of the different primitives used in socket communication.</li></ol>',
   hints: ['Two columns: server (callee) and client (caller).', 'S B L A on the server. S C on the client.', 'For each primitive: role + return value.'],
   sol: `<table class="stack"><thead><tr><th>Step</th><th>Server (callee)</th><th>Client (caller)</th></tr></thead><tbody><tr><td>Create the sockets</td><td><code>slisten = socket(...)</code></td><td><code>sclient = socket(...)</code></td></tr><tr><td>Attach to an address</td><td><code>bind(slisten, ...)</code></td><td></td></tr><tr><td>Listening mode</td><td><code>listen(slisten, ...)</code></td><td></td></tr><tr><td>Accept / request a connection</td><td><code>sservice = accept(slisten, ...)</code></td><td><code>connect(sclient, ...)</code></td></tr><tr><td>Communicate</td><td><code>read(sservice, ...)</code>, <code>write(sservice, ...)</code></td><td><code>write(sclient, ...)</code>, <code>read(sclient, ...)</code></td></tr><tr><td>Close the connection</td><td><code>close(sservice)</code></td><td><code>close(sclient)</code></td></tr><tr><td>Close the listening socket</td><td><code>close(slisten)</code></td><td></td></tr></tbody></table>
<ul><li><code>socket()</code> asks the system to create a socket; returns its descriptor, or −1.</li><li><code>bind()</code> attaches the descriptor to an address, so that processes that know the address can reach it. 0 or −1.</li><li><code>listen()</code> declares to the OS that the process is ready to accept connection requests on its listening socket.</li><li><code>connect()</code> lets a client request a connection with the server’s socket. <b>Blocking</b> until established (0) or failed (−1).</li><li><code>accept()</code> accepts a request from a client that called connect(). address and address_length give the client’s details (NULL if not needed). Returns the descriptor of the <b>service socket</b>, or −1.</li><li><code>read()</code> and <code>write()</code> exchange data.</li><li><code>close()</code> releases the descriptor. After the last one, the system frees the socket and ends the connection.</li></ul>`,
   why: 'Use three different names (slisten, sservice, sclient). It shows that you understood that accept() creates a new socket.', order: ['o3-1', 'o3-2'] },
 { n: 2, t: 'Calculation server: protocol and pseudocode', src: 'teacher', ch: 3, fig: 'calc', st: '<p>The goal of this exercise is to build a calculation server. We will limit it to the 4 basic operations: +, -, ×, /. The client connects to the server and then sends commands. A command is either a number or an operator.</p><ol><li>Give the communication protocol for each command sent.</li><li>Give possible pseudocode for the client and the server, without taking communication failure tests into account.</li></ol>',
   hints: ['A protocol = format of the requests + processing + format of the replies.', 'How can the server know if it received a number or an operator? Put a type in front.', 'The server remembers two variables, a and b.', 'When is the answer ERROR?'],
   sol: `<h4>1. Protocol</h4><p>The client opens one connection for the whole session, sends one command at a time and waits for the reply. For each client the server keeps <b>a</b> and <b>b</b>, initially empty. One command per line, ending with <code>\\n</code>, in the form <code>type:value</code>.</p>
<table class="stack"><thead><tr><th>Command</th><th>Format</th><th>Examples</th></tr></thead><tbody><tr><td>Number</td><td><code>numb:&lt;number&gt;</code></td><td>numb:5, numb:3.5</td></tr><tr><td>Operator</td><td><code>op:&lt;+ or - or * or /&gt;</code></td><td>op:+, op:/</td></tr><tr><td>Quit</td><td><code>op:f</code></td><td>op:f</td></tr></tbody></table>
<ul><li><b>numb</b>: if a is empty store in a, otherwise in b. Reply OK.</li><li><b>op</b> with + - * /: if a and b are filled, compute a op b, reply the result, empty a and b. If an operand is missing, or / with b = 0, reply ERROR.</li><li><b>op:f</b>: close the connection.</li></ul>
<table class="stack"><thead><tr><th>Client sends</th><th>State (a, b)</th><th>Server replies</th></tr></thead><tbody><tr><td>numb:8</td><td>8, –</td><td>OK</td></tr><tr><td>numb:2</td><td>8, 2</td><td>OK</td></tr><tr><td>op:/</td><td>(emptied)</td><td>4</td></tr><tr><td>numb:5</td><td>5, –</td><td>OK</td></tr><tr><td>op:-</td><td>(unchanged)</td><td>ERROR (missing operand)</td></tr><tr><td>op:f</td><td></td><td>connection closed</td></tr></tbody></table>
<h4>2a. Client</h4><pre><code>Create a socket (primitive socket())
while not_connected do
    Try to connect to the server (primitive connect())
repeat
    Display "Enter a number, an operator (+ - * /), or f to quit"
    Read the input from the keyboard (primitive scanf())
    if input is a number then
        message = "numb:" + input + "\\n"
    else
        message = "op:" + input + "\\n"      /* + - * / or f */
    Send the message (primitive write())
    if input is not f then
        Receive the reply (primitive read())
        Display the reply (primitive printf())
until input is f
Close the connection (primitive shutdown())
Destroy the socket (primitive close())</code></pre>
<h4>2b. Server</h4><pre><code>Create a listening socket (primitive socket())
Attach the socket to an address (primitive bind())
Wait for communication requests (primitive listen())
while true do
    Accept a connection request (primitive accept())
    a = empty ; b = empty
    quit = false
    while not quit do
        Receive the message (primitive read())
        Split the message at ":" into type and value
        Depending on type do:
            Case "numb":
                if a is empty then a = value
                else b = value
                Send "OK\\n" (primitive write())
            Case "op":
                if value is "f" then
                    quit = true
                else if a is empty or b is empty then
                    Send "ERROR\\n" (primitive write())
                else
                    Depending on value do:
                        Case "+": result = a + b
                        Case "-": result = a - b
                        Case "*": result = a * b
                        Case "/": if b = 0 then result = ERROR
                                  else result = a / b
                    Send result + "\\n" (primitive write())
                    a = empty ; b = empty
    Close the connection (primitive shutdown())
    Destroy the service socket (primitive close())</code></pre>`,
   why: 'Put the primitive in parentheses after each English sentence. Pseudocode is plain English, not C. You can run this server in the Code lab (mission “TD2 calculator”).', lab: 'td2e2' },
 { n: 3, t: 'Multitasking server', src: 'class', ch: 3, fig: 'fork', star: 1, st: '<p>We propose to create a client-server architecture based on multitasking, in which a micro server uses sockets of type SOCK_STREAM in the AF_INET domain to establish communications with any number of clients. The server runs on a machine with the network name tests.u-alger.dz and uses port 5015 for the service it provides. Clients can run on any machine on the network.</p><ol><li>Propose a multitasking execution structure for the server.</li><li>Give the skeletons or pseudocode of the server and the client.</li></ol>',
   hints: ['One process can serve one client. What do you create when a client arrives?', 'How does the first process know that a child has ended?', 'Take the sequential skeleton and insert one line after accept().'],
   sol: `<h4>1. Structure</h4><p>The server structure is based on multitasking. A <b>first process</b> is launched to create the listening socket and act as the <b>supervisor</b> of connection requests. When a request arrives, it creates a <b>“communication” process</b> to accept the call and handle the communication until it is released. The first process is notified of this termination by the <b>SIGCHLD</b> signal.</p>
<h4>2. Server</h4><pre><code>Set up a handler for the SIGCHLD signal (primitive signal())
Create a listening socket (primitive socket())
Attach the socket to an address (primitive bind())
Wait for communication requests (primitive listen())
while true do
    if connection request (primitive accept())
        Create a communication process (c)
        (c) while not_finished do
        (c)     Read the requests (primitive read())
        (c)     Send the responses (primitive write())
        (c) Close the streams (primitive shutdown())
        (c) Destroy the service socket (primitive close())</code></pre>
<h4>Client</h4><pre><code>Create a socket (primitive socket())
while not_connected do
    Try to connect to the server (primitive connect())
while not_finished do
    Send the requests (primitive write())
    Read the responses (primitive read())
    Process the responses
Close the streams (primitive shutdown())
Destroy the socket (primitive close())</code></pre>`,
   why: '“(c)” marks the lines executed by the child. Without this mark, the marker cannot see who does what.', order: ['o3-3'] },
 { n: 4, t: 'Several servers and parallel execution', src: 'class', ch: 3, fig: 'sched', st: '<p>We want to have several instances of the same service (for example, a compilation service) on several different machines, i.e. multiple servers.</p><ol><li>Propose an organization to provide such a service efficiently.</li><li>Give the pseudocode of the main server, the various secondary servers, and the clients.</li></ol><p>We now seek parallel execution by exploiting the parallelism made possible by the server.</p><ol start="3"><li>Describe how such parallelism is possible on such an architecture.</li><li>Draw, on a scheduling diagram, a parallel execution scenario showing the different processes involved in this execution.</li></ol>',
   hints: ['Think of a load balancer: one door, many workers.', 'The main server is a server for the clients and a client for the secondary servers.', 'Count the clients that a main server without fork can handle at one instant. The answer is one.', 'In the diagram, time is horizontal. Make the two “compile” boxes overlap.'],
   sol: `<h4>1. Organization</h4><p>One <b>main server</b> is the only entry point. It does not compile: it receives the clients’ requests and <b>distributes</b> them to several <b>secondary servers</b>. Each secondary server performs the service and sends the result to the main server, which forwards it to the right client.</p>
<h4>2. Main server</h4><pre><code>Create a listening socket (socket())
Attach the socket to an address (bind())
Wait for communication requests (listen())
while true do
    Accept a client connection (accept())
    Receive the compilation request (read())
    Select an available secondary server
    Connect to the secondary server (connect())
    Send the compilation request (write())
    Receive the compilation result (read())
    Send the result to the client (write())
    Close the secondary server connection (close())
    Close the client connection (close())
Close the service socket (close())</code></pre><h4>Secondary server</h4><pre><code>Create a listening socket (socket())
Attach the socket to an address (bind())
Wait for communication requests (listen())
while true do
    Accept a connection from the main server (accept())
    Receive the compilation request (read())
    Compile the program
    Send the compilation result (write())
    Close the connection with the main server (close())</code></pre><h4>Client</h4><p>Unchanged: the same skeleton as in Exercises 2 and 3. It only knows the main server.</p>
<h4>3. Parallelism</h4><p>With this code the main server has one process. It handles <b>one client at a time</b>: it waits for the reply of the secondary server before it accepts the next client. So we apply Exercise 3 <b>to the main server</b>: for each client it creates a communication process (or a thread) that dispatches, waits and replies, while the first process goes back to accept(). We do the same on the secondary servers. Then several compilations run at the same time on different machines.</p>
<h4>4. Scheduling diagram</h4><p>Press “With communication processes” and “Without” on the figure. In the first case both compilations <b>overlap</b>. In the second, compilation 2 starts only after compilation 1 ends, although server 2 was idle.</p>`,
   why: 'Draw one column per machine and one box per task. Check which boxes overlap: that is the parallelism.', order: ['o3-4'] }
]},
{ id: 'td3', t: 'Tutorial 3', sub: 'RPC and CORBA', ex: [
 { n: 1, t: 'How RPC works', src: 'mine', ch: 4, fig: 'rpc', st: '<p>Explain how a Remote Procedure Call (RPC) system works by detailing the following steps:</p><ul><li><b>Client stub</b>: What is its role, and how does it prepare the procedure call for transmission?</li><li><b>Server stub (Skeleton)</b>: How does it handle incoming requests, and what happens after the procedure call has been processed?</li></ul>',
   hints: ['The stub represents the server. The skeleton represents the client.', 'P U P U: pack, unpack, pack, unpack.', 'Do not forget that the client waits.'],
   sol: `<p><b>Idea:</b> the client calls a procedure on another machine as if it were local. The network is hidden by two generated pieces of code.</p><h4>Client stub</h4><ol><li>Represents the server on the client site: same name and same parameters as the remote procedure.</li><li>Receives the local call.</li><li><b>Packs the parameters</b> into a message (marshalling) in a common data format.</li><li>Creates a <b>unique identifier</b> for the call and adds the procedure number.</li><li>Sends the request and puts the client process <b>on hold</b>.</li></ol><h4>Server stub (skeleton)</h4><ol><li>Represents the client on the server site.</li><li>Receives the call as a message and <b>unpacks the parameters</b> (unmarshalling).</li><li>Reads the procedure number and creates or selects a process or thread to execute the procedure.</li><li>After the execution, <b>packs the result</b> and sends it to the caller.</li></ol><h4>Back on the client</h4><p>The client stub receives the reply, unpacks the result, wakes up the client and returns like a local procedure return.</p>`,
   why: 'No teacher solution was found for Tutorial 3. This answer follows the course slide “Functions of the stubs” line by line.', order: ['o4-1'] },
 { n: 2, t: 'Develop an RPC application', src: 'mine', ch: 4, fig: 'rpcgen', st: '<ol><li>List the steps needed to develop an RPC application.</li><li>Give pseudocode for a remote addition operation via RPC.</li></ol>',
   hints: ['Interface → generate → server → client → compile → run.', 'A remote procedure has one argument: group a and b.', 'The client needs: connect, call, test, display, close.'],
   sol: `<h4>1. Steps</h4><ol><li>Write the interface file (<code>add.x</code>): types, program, version, procedures.</li><li>Run <code>rpcgen</code>: client stub, skeleton, header, XDR conversion.</li><li>Write the server procedure.</li><li>Write the client.</li><li>Compile both programs.</li><li>Start the portmapper (rpcbind) and the server, then run the client.</li></ol><h4>2. Remote addition</h4><pre><code>// Interface (add.x)
struct operands { int a; int b; };
program ADD_PROG { version ADD_VERS { int ADD(operands) = 1; } = 1; } = 0x31230000;

// Server procedure
function add_1_svc(operands args) returns int
    result = args.a + args.b
    return result

// Client
main(host)
    clnt = connect to ADD_PROG, ADD_VERS on host   (clnt_create())
    if clnt is NULL then display error ; exit
    args.a = 5 ; args.b = 3
    result = add_1(args, clnt)                     // looks like a local call
    if result is NULL then display "call failed"
    else display result                            // 8
    close the connection                           (clnt_destroy())</code></pre>`,
   why: 'Write the three parts (interface, server, client) even if the question says only “pseudocode”. Run the real version in the Code lab.', lab: 'add', order: ['o4-2'] },
 { n: 3, t: 'CORBA: definition, characteristics, architecture', src: 'mine', ch: 5, fig: 'corba', st: '<ol><li>Define what CORBA is.</li><li>What are the main characteristics of CORBA?</li><li>Use the CORBA architecture to explain the role of each component in a CORBA application.</li></ol>',
   hints: ['Expand the acronym, then say who defines it and why.', 'Isolation, synchronous/asynchronous, dynamic, independent of language.', 'Follow the request from left to right on the figure.'],
   sol: `<p><b>1.</b> CORBA (<b>Common Object Request Broker Architecture</b>) is a standard of the <b>OMG</b> that lets distributed objects communicate, whatever their programming language, operating system or machine.</p><p><b>2.</b></p><ul><li>Client-server model with an intermediate agent, the <b>ORB</b>.</li><li><b>Isolation</b> of clients and servers: only the agent knows addresses and capabilities; clients and servers can be added without modifying the others.</li><li><b>Synchronous or asynchronous</b> communication.</li><li><b>Very dynamic</b>: the same code can be client and then server.</li><li>Interfaces in <b>IDL</b>: independent of languages and platforms.</li></ul><p><b>3.</b> Following the figure:</p><ul><li><b>Client application</b>: asks for services.</li><li><b>Object reference</b>: designates the remote object, the client uses it to invoke operations.</li><li><b>Object interface</b>: the operations available, described in IDL.</li><li><b>CORBA bus (ORB)</b>: finds the object, carries the <b>request</b> (operation, target, parameters) and the reply.</li><li><b>CORBA object</b>: the target object as seen through the bus.</li><li><b>Activation</b>: links this object to an implementation in memory (object adapter).</li><li><b>Object state</b>: its current data. <b>Implementation code</b>: the code of its methods.</li><li><b>Server application</b>: hosts the implementation objects.</li></ul>`,
   why: 'Question 3 is a “describe the figure” question. Learn to redraw the figure and you get the plan of the answer for free.' },
 { n: 4, t: 'Read the CORBA pseudocode', src: 'mine', ch: 5, fig: 'corbacall', st: `<p>Describe the function of the primitives in the pseudocode below (for example, orb.run()).</p><pre><code>// Server
orb = corba.initialize();
calculator_impl = new CalculatorImpl();
corba.register_object(calculator_impl, "Calculator");
orb.run();

// Client
orb = corba.initialize();
calculator = corba.resolve("Calculator");
result1 = calculator.add(10, 5);
result2 = calculator.subtract(10, 5);
display("Result of the addition: " + result1);
display("Result of the subtraction: " + result2);
orb.close();</code></pre>`,
   hints: ['Server: init, create, register, run.', 'Client: init, resolve, call, close.', 'What would happen without orb.run()?'],
   sol: `<table class="stack"><thead><tr><th>Primitive</th><th>Function</th></tr></thead><tbody><tr><td><code>import corba</code></td><td>Loads the CORBA libraries.</td></tr><tr><td><code>interface Calculator {…}</code></td><td>Contract of the remote object: the operations add and subtract.</td></tr><tr><td><code>corba.initialize()</code></td><td>Starts the ORB and returns it. Needed on both sides before any other call.</td></tr><tr><td><code>new CalculatorImpl()</code></td><td>Creates the implementation object, with the real code.</td></tr><tr><td><code>corba.register_object(obj, "Calculator")</code></td><td>Publishes the object under the name “Calculator” so that clients can find it.</td></tr><tr><td><code>orb.run()</code></td><td>Puts the server in an endless waiting loop: the ORB receives the requests and sends them to the object. Without it, the server would end.</td></tr><tr><td><code>corba.resolve("Calculator")</code></td><td>Asks for the object with this name and returns a <b>reference</b> (not a copy).</td></tr><tr><td><code>calculator.add(10, 5)</code></td><td>Remote call: the stub packs 10 and 5, the ORB carries the request, the server computes 15, the result comes back. subtract gives 5.</td></tr><tr><td><code>display(…)</code></td><td>Local display on the client.</td></tr><tr><td><code>orb.close()</code></td><td>Ends the use of the ORB and frees its resources.</td></tr></tbody></table>`,
   why: 'For each line answer two questions: what does it do, and what would break without it?', order: ['o5-1', 'o5-2'] }
]}
];
 if (typeof module !== 'undefined') module.exports = TDS;
