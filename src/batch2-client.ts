// Browser modules of the second component batch and boards (client-board.js), appended after client-calendar.js by server.tsx (each uses window.__aui).
import clientOverlay from "./client-overlay.js" with { type: "text" };
import clientMedia from "./client-media.js" with { type: "text" };
import clientCode from "./client-code.js" with { type: "text" };
import clientControls from "./client-controls.js" with { type: "text" };
import clientAgent from "./client-agent.js" with { type: "text" };
import clientBoard from "./client-board.js" with { type: "text" };
export default [clientOverlay, clientMedia, clientCode, clientControls, clientAgent, clientBoard].join("\n");
