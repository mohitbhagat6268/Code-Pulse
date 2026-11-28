#!/usr/bin/env node
import path from "path";
import { exec } from "child_process";
import "../server.js";

const targetArg = process.argv[2] || ".";
const resolvedFolder = path.resolve(process.cwd(), targetArg);
const url = `http://localhost:4000?folder=${encodeURIComponent(resolvedFolder)}`;

console.log(`Opening CodePulse for: ${resolvedFolder}`);

// Auto-open in default Windows browser
setTimeout(() => {
  exec(`start "" "${url}"`);
}, 800);