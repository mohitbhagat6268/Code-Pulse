import fs from "fs";
import path from "path";
import { ESLint } from "eslint";
import js from "@eslint/js";
import globals from "globals";

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", "coverage", "__pycache__"
]);

const ALLOWED_EXTS = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".py", ".html", ".json", ".php", ".java", ".go"
]);

// Regex rules for common exposed API keys & secrets
const SECRET_RULES = [
  { name: "Google / Firebase API Key", regex: /AIza[0-9A-Za-z\-_]{35}/g, envName: "GOOGLE_API_KEY" },
  { name: "OpenAI API Key", regex: /sk-[a-zA-Z0-9]{20,}/g, envName: "OPENAI_API_KEY" },
  { name: "AWS Access Key", regex: /AKIA[0-9A-Z]{16}/g, envName: "AWS_ACCESS_KEY_ID" },
  { name: "Stripe Live Key", regex: /sk_live_[0-9a-zA-Z]{24,}/g, envName: "STRIPE_SECRET_KEY" },
  { name: "GitHub Token", regex: /ghp_[0-9a-zA-Z]{36}/g, envName: "GITHUB_TOKEN" },
  { name: "MongoDB URI with Password", regex: /mongodb\+srv:\/\/[^:\s]+:[^@\s]+@[^\s"']+/g, envName: "MONGODB_URI" },
  {
    name: "Generic Hardcoded Secret",
    regex: /(?:api_key|apikey|secret|password|token)\s*[:=]\s*["'`]([A-Za-z0-9_\-]{12,})["'`]/gi,
    envName: "APP_SECRET"
  }
];

// Lightweight static code checks
const CODE_RULES = [
  {
    name: "Dangerous eval() usage",
    severity: "high",
    regex: /\beval\s*\(/g,
    tip: "Avoid eval(). Use JSON.parse() or structured logic to prevent code injection."
  },
  {
    name: "Insecure HTTP URL",
    severity: "medium",
    regex: /http:\/\/(?!localhost|127\.0\.0\.1)/g,
    tip: "Switch to HTTPS to protect data in transit."
  },
  {
    name: "Empty catch block",
    severity: "medium",
    regex: /catch\s*\([^)]*\)\s*\{\s*\}/g,
    tip: "Log or handle errors inside catch blocks instead of swallowing them silently."
  },
  {
    name: "Outdated var declaration",
    severity: "low",
    regex: /\bvar\s+[a-zA-Z_$]/g,
    tip: "Use const or let instead of var to avoid hoisting and scoping bugs."
  }
];

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [
    js.configs.recommended,
    {
      files: ["**/*.{js,jsx,mjs,cjs}"],
      languageOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        parserOptions: { ecmaFeatures: { jsx: true } },
        globals: { ...globals.browser, ...globals.node }
      },
      rules: {
        "no-unused-vars": "warn",
        "no-undef": "error",
        "no-console": "off"
      }
    }
  ]
});

function walkDir(dir, fileList = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, fileList);
    } else if (ALLOWED_EXTS.has(path.extname(entry.name)) && !entry.name.startsWith(".env")) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

export async function scanProject(folderPath) {
  if (!fs.existsSync(folderPath)) {
    throw new Error("Folder path does not exist.");
  }

  const files = walkDir(folderPath);
  const secrets = [];
  const issues = [];
  const hygieneWarnings = [];

  // Check .gitignore hygiene
  const gitignorePath = path.join(folderPath, ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    hygieneWarnings.push("No .gitignore file found. Your .env and node_modules could be accidentally pushed to Git.");
  } else {
    const gitignoreContent = fs.readFileSync(gitignorePath, "utf-8");
    if (!gitignoreContent.includes(".env")) {
      hygieneWarnings.push(".env is NOT listed in .gitignore. Add it immediately to prevent leaking secrets.");
    }
  }

  for (const file of files) {
    const content = fs.readFileSync(file, "utf-8");
    const lines = content.split("\n");
    const relPath = path.relative(folderPath, file);

    lines.forEach((line, index) => {
      const lineNum = index + 1;

      // 1. Secret detection
      for (const rule of SECRET_RULES) {
        rule.regex.lastIndex = 0;
        let match;
        while ((match = rule.regex.exec(line)) !== null) {
          const detectedValue = match[1] || match[0];
          secrets.push({
            file: relPath,
            fullPath: file,
            line: lineNum,
            type: rule.name,
            envName: rule.envName,
            rawMatch: detectedValue,
            snippet: line.trim().slice(0, 120)
          });
        }
      }

      // 2. Code issue detection
      for (const rule of CODE_RULES) {
        rule.regex.lastIndex = 0;
        if (rule.regex.test(line)) {
          issues.push({
            file: relPath,
            line: lineNum,
            type: rule.name,
            severity: rule.severity,
            tip: rule.tip,
            snippet: line.trim().slice(0, 120)
          });
        }
      }
    });

    // 3. Real JS/JSX static analysis via ESLint (runs once per file)
    const ext = path.extname(file);
    if ([".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
      try {
        const results = await eslint.lintText(content, { filePath: file });
        for (const msg of results[0]?.messages || []) {
          issues.push({
            file: relPath,
            line: msg.line || 1,
            type: msg.ruleId ? `ESLint: ${msg.ruleId}` : "Syntax Error",
            severity: msg.severity === 2 ? "high" : "medium",
            tip: msg.message,
            snippet: (lines[(msg.line || 1) - 1] || "").trim().slice(0, 120)
          });
        }
      } catch {
        // Skip files ESLint cannot parse
      }
    }
  }

  // Calculate simple 0-100 health score
  let score = 100 - (secrets.length * 20) - (issues.length * 4) - (hygieneWarnings.length * 10);
  score = Math.max(0, Math.min(100, score));

  return {
    folderPath,
    totalFilesScanned: files.length,
    scannedFiles: files.map((f) => path.relative(folderPath, f)),
    score,
    secrets,
    issues,
    hygieneWarnings
  };
}
export async function scanUploadedFiles(uploadedFiles) {
  const secrets = [];
  const issues = [];
  const hygieneWarnings = [];

  const gitignoreFile = uploadedFiles.find((f) => f.relPath.endsWith(".gitignore"));
  if (!gitignoreFile) {
    hygieneWarnings.push("No .gitignore file found. Your .env and node_modules could be accidentally pushed to Git.");
  } else if (!gitignoreFile.content.includes(".env")) {
    hygieneWarnings.push(".env is NOT listed in .gitignore. Add it immediately to prevent leaking secrets.");
  }

  for (const { relPath, content } of uploadedFiles) {
    if (relPath.endsWith(".gitignore")) continue;
    const lines = content.split("\n");

    lines.forEach((line, index) => {
      const lineNum = index + 1;

      for (const rule of SECRET_RULES) {
        rule.regex.lastIndex = 0;
        let match;
        while ((match = rule.regex.exec(line)) !== null) {
          const detectedValue = match[1] || match[0];
          secrets.push({
            file: relPath,
            line: lineNum,
            type: rule.name,
            envName: rule.envName,
            rawMatch: detectedValue,
            snippet: line.trim().slice(0, 120),
            readOnly: true
          });
        }
      }

      for (const rule of CODE_RULES) {
        rule.regex.lastIndex = 0;
        if (rule.regex.test(line)) {
          issues.push({
            file: relPath,
            line: lineNum,
            type: rule.name,
            severity: rule.severity,
            tip: rule.tip,
            snippet: line.trim().slice(0, 120)
          });
        }
      }
    });

    const ext = path.extname(relPath);
    if ([".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
      try {
        const results = await eslint.lintText(content, { filePath: relPath });
        for (const msg of results[0]?.messages || []) {
          issues.push({
            file: relPath,
            line: msg.line || 1,
            type: msg.ruleId ? `ESLint: ${msg.ruleId}` : "Syntax Error",
            severity: msg.severity === 2 ? "high" : "medium",
            tip: msg.message,
            snippet: (lines[(msg.line || 1) - 1] || "").trim().slice(0, 120)
          });
        }
      } catch {
        // Skip unparseable files
      }
    }
  }

  let score = 100 - (secrets.length * 20) - (issues.length * 4) - (hygieneWarnings.length * 10);
  score = Math.max(0, Math.min(100, score));

  return {
    folderPath: "Uploaded Browser Folder",
    totalFilesScanned: uploadedFiles.length,
    scannedFiles: uploadedFiles.map((f) => f.relPath).filter((p) => !p.endsWith(".gitignore")),
    score,
    secrets,
    issues,
    hygieneWarnings
  };
}
