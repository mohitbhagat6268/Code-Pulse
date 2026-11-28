import fs from "fs";
import path from "path";

function detectFramework(folderPath) {
  const hasViteConfig =
    fs.existsSync(path.join(folderPath, "vite.config.js")) ||
    fs.existsSync(path.join(folderPath, "vite.config.ts"));

  if (hasViteConfig) return "vite";

  const pkgPath = path.join(folderPath, "package.json");
  if (fs.existsSync(pkgPath)) {
    const pkg = fs.readFileSync(pkgPath, "utf-8");
    if (pkg.includes('"vite"')) return "vite";
    if (pkg.includes('"react-scripts"')) return "cra";
  }

  return "node";
}

export function moveSecretToEnv({ folderPath, fullPath, line, rawMatch, envName }) {
  const envPath = path.join(folderPath, ".env");
  const gitignorePath = path.join(folderPath, ".gitignore");
  const framework = detectFramework(folderPath);
  const ext = path.extname(fullPath);

  // Prefix env variable based on framework
  let baseEnvName = envName;
  if (ext !== ".py") {
    if (framework === "vite" && !baseEnvName.startsWith("VITE_")) {
      baseEnvName = `VITE_${baseEnvName}`;
    } else if (framework === "cra" && !baseEnvName.startsWith("REACT_APP_")) {
      baseEnvName = `REACT_APP_${baseEnvName}`;
    }
  }

  // 1. Append key to .env (avoid duplicates)
  let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";
  let finalEnvName = baseEnvName;
  let counter = 1;

  while (envContent.includes(`${finalEnvName}=`)) {
    finalEnvName = `${baseEnvName}_${counter++}`;
  }

  const newEntry = `${envContent.endsWith("\n") || envContent === "" ? "" : "\n"}${finalEnvName}=${rawMatch}\n`;
  fs.appendFileSync(envPath, newEntry, "utf-8");

  // 2. Ensure .env is inside .gitignore
  let gitignoreContent = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf-8") : "";
  if (!gitignoreContent.split("\n").some((l) => l.trim() === ".env")) {
    const prefix = gitignoreContent.endsWith("\n") || gitignoreContent === "" ? "" : "\n";
    fs.appendFileSync(gitignorePath, `${prefix}.env\n`, "utf-8");
  }

  // 3. Replace the hardcoded string in the target source file
  const fileContent = fs.readFileSync(fullPath, "utf-8");
  const lines = fileContent.split("\n");
  const targetLine = lines[line - 1];

  let replacement = `process.env.${finalEnvName}`;
  if (ext === ".py") {
    replacement = `os.getenv("${finalEnvName}")`;
  } else if (framework === "vite") {
    replacement = `import.meta.env.${finalEnvName}`;
  }

  const quotedPatterns = [`"${rawMatch}"`, `'${rawMatch}'`, `\`${rawMatch}\``];
  let updatedLine = targetLine;

  for (const qp of quotedPatterns) {
    if (updatedLine.includes(qp)) {
      updatedLine = updatedLine.replace(qp, replacement);
      break;
    }
  }

  lines[line - 1] = updatedLine;
  fs.writeFileSync(fullPath, lines.join("\n"), "utf-8");

  return {
    success: true,
    envVar: finalEnvName,
    message: `Detected ${framework.toUpperCase()} project. Moved secret to .env as ${finalEnvName} and updated ${path.basename(fullPath)}.`
  };
}