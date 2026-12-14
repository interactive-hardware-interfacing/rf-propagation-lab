// Tabs in tab-bar order. Add a tab by importing its module here; nothing else to wire.
import budget from './budget.js';
import noise from './noise.js';
import freespace from './freespace.js';
import ground from './ground.js';
import terrain from './terrain.js';
import fading from './fading.js';
import systems from './systems.js';

export const TABS = [budget, noise, freespace, ground, terrain, fading, systems];
