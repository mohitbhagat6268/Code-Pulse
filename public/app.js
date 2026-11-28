const isLocalhost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
let currentFolder = "";
let lastReport = null;
let uploadedFilesMap = {};

const escapeHtml = (str) =>
  String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));

async function browseFolder() {
  if (isLocalhost) {
    const res = await fetch("/api/pick-folder");
    const data = await res.json();
    if (data.folderPath) {
      document.getElementById("folderInput").value = data.folderPath;
      runScan();
    }
  } else {
    document.getElementById("browserFolderInput").click();
  }
}

async function handleBrowserFolder(event) {
  const rawFiles = Array.from(event.target.files || []);
  if (!rawFiles.length) return;

  const ignoreDirs = ["node_modules/", ".git/", "dist/", "build/", ".next/", "coverage/"];
  const allowedExts = [".js", ".jsx", ".ts", ".tsx", ".py", ".html", ".json", ".php", ".java", ".go"];
  const ignoreFiles = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"];

  const status = document.getElementById("statusMsg");
  status.classList.remove("hidden");
  status.textContent = "Reading and scanning selected folder...";

  uploadedFilesMap = {};
  const payloadFiles = [];

  for (const file of rawFiles) {
    const relPath = file.webkitRelativePath || file.name;
    if (ignoreDirs.some((d) => relPath.includes(d))) continue;
    if (ignoreFiles.includes(file.name)) continue;

    const isGitignore = file.name === ".gitignore";
    const hasAllowedExt = allowedExts.some((ext) => file.name.endsWith(ext));
    if ((!hasAllowedExt && !isGitignore) || file.name.startsWith(".env")) continue;
    if (file.size > 500_000) continue;

    const content = await file.text();
    payloadFiles.push({ relPath, content });
    uploadedFilesMap[relPath] = content;
  }

  document.getElementById("folderInput").value = rawFiles[0].webkitRelativePath.split("/")[0];

  const res = await fetch("/api/scan-uploaded", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ files: payloadFiles })
  });

  const data = await res.json();
  if (!res.ok) {
    status.textContent = "Error: " + data.error;
    return;
  }

  status.classList.add("hidden");
  renderReport(data);
}

async function runScan() {
  const folderPath = document.getElementById("folderInput").value.trim();
  if (!folderPath) return;
  currentFolder = folderPath;

  const status = document.getElementById("statusMsg");
  status.classList.remove("hidden");
  status.textContent = "Scanning folder...";

  const res = await fetch("/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folderPath })
  });

  const data = await res.json();
  if (!res.ok) {
    status.textContent = "Error: " + data.error;
    return;
  }

  status.classList.add("hidden");
  renderReport(data);
}

function renderReport(data) {
  lastReport = data;
  document.getElementById("results").classList.remove("hidden");
  document.getElementById("scoreBadge").classList.remove("hidden");
  document.getElementById("exportMdBtn").classList.remove("hidden");
  document.getElementById("exportHtmlBtn").classList.remove("hidden");
  document.getElementById("scoreValue").textContent = `${data.score}/100`;

  const hygieneSec = document.getElementById("hygieneSection");
  const hygieneList = document.getElementById("hygieneList");
  if (data.hygieneWarnings.length) {
    hygieneSec.classList.remove("hidden");
    hygieneList.innerHTML = data.hygieneWarnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("");
  } else {
    hygieneSec.classList.add("hidden");
  }

  document.getElementById("secretCount").textContent = data.secrets.length;
  const secretsList = document.getElementById("secretsList");
  secretsList.innerHTML = data.secrets.length
    ? data.secrets.map((s) => `
        <div class="item-box item-secret">
          <div class="item-meta">
            <div class="item-title title-rose">${escapeHtml(s.type)} <span class="item-file">— ${escapeHtml(s.file)}:${s.line}</span></div>
            <pre class="code-block">${escapeHtml(s.snippet)}</pre>
          </div>
          ${s.readOnly
            ? `<span class="badge">Run locally to auto-fix</span>`
            : `<button onclick='fixSecret(${JSON.stringify(s)})' class="btn btn-danger">Move to .env</button>`
          }
        </div>
      `).join("")
    : `<p class="empty-ok">No exposed API keys found.</p>`;

  document.getElementById("issueCount").textContent = data.issues.length;
  const issuesList = document.getElementById("issuesList");
  issuesList.innerHTML = data.issues.length
    ? data.issues.map((i) => `
        <div class="item-box">
          <div class="item-title title-sky">${escapeHtml(i.type)} <span class="badge">${i.severity}</span></div>
          <div class="item-file">${escapeHtml(i.file)}:${i.line}</div>
          <p class="tip-text">${escapeHtml(i.tip)}</p>
        </div>
      `).join("")
    : `<p class="empty-ok">No static code issues detected.</p>`;

  const fileSelect = document.getElementById("fileSelect");
  fileSelect.innerHTML = data.scannedFiles.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join("");
}

async function fixSecret(secretObj) {
  const res = await fetch("/api/autofix", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...secretObj, folderPath: currentFolder })
  });
  const data = await res.json();
  alert(data.message || data.error);
  runScan();
}

async function runAIReview() {
  const relPath = document.getElementById("fileSelect").value;
  const selected = document.getElementById("aiProvider").value;
  const isOllama = selected === "ollama";
  const provider = isOllama ? "ollama" : "gemini";
  const model = isOllama ? "qwen2.5-coder:3b" : selected.split(":")[1];

  const out = document.getElementById("aiOutput");
  out.classList.remove("hidden");
  out.innerHTML = `<p class="item-file">Analyzing ${escapeHtml(relPath)} with ${escapeHtml(model)}...</p>`;

  const res = await fetch("/api/ai-review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      folderPath: currentFolder,
      relPath,
      provider,
      model,
      code: isLocalhost ? null : uploadedFilesMap[relPath]
    })
  });
  const data = await res.json();

  if (!res.ok) {
    out.innerHTML = `<p class="title-rose">${escapeHtml(data.error)}</p>`;
    return;
  }

  out.innerHTML = `
    <p><strong>Summary:</strong> ${escapeHtml(data.summary)}</p>
    <div>
      <strong class="title-warning">Potential Bugs:</strong>
      <ul>${(data.bugs || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
    </div>
    <div>
      <strong class="empty-ok">Security Advice:</strong>
      <ul>${(data.securityAdvice || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ul>
    </div>
    <div>
      <strong class="title-purple">Better Approach:</strong>
      <p class="tip-text">${escapeHtml(data.betterApproach?.explanation || "")}</p>
      <pre class="code-block code-block-ai">${escapeHtml(data.betterApproach?.code || "")}</pre>
    </div>
  `;
}
function exportReport(format) {
  if (!lastReport) return;
  const date = new Date().toLocaleString();
  let content = "";
  let mime = "text/markdown";
  let ext = "md";

  if (format === "md") {
    content = [
      `# CodePulse Audit Report`,
      `- **Folder:** \`${lastReport.folderPath}\``,
      `- **Date:** ${date}`,
      `- **Security Score:** ${lastReport.score}/100`,
      `- **Files Scanned:** ${lastReport.totalFilesScanned}\n`,
      `## Exposed Secrets (${lastReport.secrets.length})`,
      ...(lastReport.secrets.length
        ? lastReport.secrets.map((s) => `- **${s.type}** in \`${s.file}:${s.line}\``)
        : ["- None found."]),
      `\n## Code & ESLint Issues (${lastReport.issues.length})`,
      ...(lastReport.issues.length
        ? lastReport.issues.map((i) => `- **[${i.severity.toUpperCase()}] ${i.type}** (\`${i.file}:${i.line}\`): ${i.tip}`)
        : ["- None found."])
    ].join("\n");
  } else {
    mime = "text/html";
    ext = "html";
    content = [
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>CodePulse Report</title>`,
      `<style>body{font-family:system-ui,sans-serif;max-width:850px;margin:32px auto;padding:0 16px;color:#0f172a}h1{color:#059669}li{margin:6px 0}code{background:#f1f5f9;padding:2px 6px;border-radius:4px}</style></head>`,
      `<body><h1>CodePulse Audit Report</h1>`,
      `<p><strong>Folder:</strong> <code>${escapeHtml(lastReport.folderPath)}</code><br><strong>Date:</strong> ${escapeHtml(date)}<br><strong>Score:</strong> ${lastReport.score}/100</p>`,
      `<h2>Exposed Secrets (${lastReport.secrets.length})</h2><ul>`,
      lastReport.secrets.map((s) => `<li><strong>${escapeHtml(s.type)}</strong> — <code>${escapeHtml(s.file)}:${s.line}</code></li>`).join("") || "<li>None found.</li>",
      `</ul><h2>Code & ESLint Issues (${lastReport.issues.length})</h2><ul>`,
      lastReport.issues.map((i) => `<li><strong>[${escapeHtml(i.severity.toUpperCase())}] ${escapeHtml(i.type)}</strong> (<code>${escapeHtml(i.file)}:${i.line}</code>): ${escapeHtml(i.tip)}</li>`).join("") || "<li>None found.</li>",
      `</ul></body></html>`
    ].join("");
  }

  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `codepulse-report.${ext}`;
  a.click();
  URL.revokeObjectURL(a.href);
}

window.addEventListener("DOMContentLoaded", () => {
  if (!isLocalhost) {
    const ollamaOption = document.querySelector('#aiProvider option[value="ollama"]');
    if (ollamaOption) ollamaOption.remove();
  }

  const params = new URLSearchParams(window.location.search);
  const folder = params.get("folder");
  if (folder) {
    document.getElementById("folderInput").value = folder;
    runScan();
  }
});