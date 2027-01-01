# DIS exam revision

An interactive revision site for the **Distributed Information Systems** module, with a code lab that runs Java and C network programs inside the browser.

**[Open the site](https://wafa-lgtm.github.io/dis-exam-revision/)**

![Home screen: one cable to plug in for each chapter](docs/screenshots/desktop.png)

| Code lab | Course |
|---|---|
| ![A server and a client side by side in the code lab](docs/screenshots/code-lab.png) | ![Six chapters of short lessons](docs/screenshots/course.png) |

## The problem

Sockets, RPC, CORBA and RMI are hard to revise from slides. Practising them means installing old tools and running a server and a client together. This site puts the lessons, the questions and a working practice environment in one page.

## Who it is for

Third-year computer science students taking the module.

## Features

- **Course:** 51 short lessons that ask a question before they explain. Each one has a plain-words summary, a sentence to write in the exam and the common mistake
- **Memory round:** a missed question returns until it is right, then once more at the end of the chapter. Finishing it brings the chapter to 100%
- **Dictionary:** 289 technical words explained simply. Tap a bold word with dots under it in a lesson to see its meaning, with the French name
- **Arabic, only if you want it:** switch the whole site, or only one page, with the **العربية** button. In English pages, **ع** shows the Arabic of one part; in Arabic pages, **EN** shows its English. Technical words, code and diagrams stay in English
- **Arena:** 287 questions with an explanation for every answer, and a boss for each chapter
- **Tutorials:** Tutorials 1 to 3 with solutions
- **Code lab:** 14 missions in Java or C, with automatic tests and hints
- **Exam hall:** four timed training papers marked out of 20, plus random ones
- **PDFs** to print, including a one-page sheet

## Technologies

HTML, CSS and JavaScript with no framework and no build step. Progress is stored in the browser.

## How it works

```mermaid
flowchart LR
  A[Java or C code] --> B[lang.js: tokenizer and parser]
  I[IDL file] --> J[idl2java.js] --> B
  B --> C[runtime.js: interpreter and scheduler]
  C <--> D[Simulated TCP, UDP, RPC, CORBA and RMI]
  C --> E[labs.js: mission tests]
```

| File | Role |
|---|---|
| `js/lang.js` | Reads the parts of Java and C used in the labs |
| `js/runtime.js` | Runs the programs on a simulated network |
| `js/idl2java.js` | Imitates the IDL compiler |
| `js/labs.js`, `js/sol.js` | Missions, their tests and solutions |
| `js/course.js`, `js/more.js`, `js/words.js`, `js/ar.js`, `js/bank.js`, `js/tds.js`, `js/exams.js` | Lessons, dictionary, Arabic help, questions, tutorials and exams |
| `js/app.js` | The interface |

**Running a server and a client together.** Each simulated thread is a JavaScript generator. When a program waits, for example in `accept()`, its generator pauses and the scheduler moves on to another. Several programs can therefore run side by side in one page, and a limit on steps stops infinite loops.

## Run it locally

Download the repository and open `index.html`. There is nothing to install.

## Testing

Every mission has its own tests. This command runs them all against the reference solutions:

```bash
node -e "const L=require('./js/labs.js');let ok=0,n=0;for(const m of L.list)for(const r of L.check(m,m.sol).res){n++;ok+=r.ok}console.log(ok+'/'+n)"
```

Current result: `56/56`, across 14 missions.

## Known limitations

- The code lab is a simulator. It covers the Java and C the labs use, but not `fork()`, and it imitates `rpcgen` and the CORBA tools. Try your final code on a real machine too.
- The exams are training papers, not real ones, and there may be mistakes. If something differs from what your teacher says, follow your teacher.
- Progress stays in one browser.

## Sources and development

Wafaa Berbache found the problem, worked out the solution and tested the result. The site was made with AI assistance from the course material. Each tutorial solution says whether it is the teacher's official one, was done in class, or was written for this site.
