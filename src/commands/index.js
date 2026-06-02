import * as aura from "./aura.js";
import * as leaderboard from "./leaderboard.js";
import * as addrule from "./addrule.js";

export const commands = [aura, leaderboard, addrule];

// name -> module map, for the interaction dispatcher.
export const commandMap = new Map(commands.map((c) => [c.data.name, c]));
