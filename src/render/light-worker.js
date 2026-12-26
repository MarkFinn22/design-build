import { lightGrid } from './light-grid.js';
onmessage = e => { const r = lightGrid(e.data); postMessage({ job: e.data.job, result: r }, r ? [r.data.buffer] : []); };
