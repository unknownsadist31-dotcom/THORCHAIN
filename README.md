## Getting Started

Use Node.js 22 (see `.nvmrc`), then install the locked dependencies:

```bash
npm ci
```

The project npm configuration skips dependency lifecycle scripts because a transitive `near-sdk-js` install script aborts on Windows. Required native packages are distributed with their platform binaries, and the production build has been verified with scripts disabled.

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.
