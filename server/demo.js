// Starts BES with example data kept only in memory.
process.env.BES_DEMO = '1';
await import('./server.js');
