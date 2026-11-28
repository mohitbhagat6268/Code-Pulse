import { execFile } from "child_process";
import express from "express";
import cors from "cors";
import path from "path";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { scanProject, scanUploadedFiles } from "./scanner.js";
import { moveSecretToEnv } from "./autofix.js";
import { analyzeFileWithAI } from "./aiAdvisor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
app.use(cors());
app.use(express.json({ limit: "25mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/scan", async (req, res) => {
  try {
    const { folderPath } = req.body;
    const report = await scanProject(folderPath);
    res.json(report);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/autofix", (req, res) => {
  try {
    const result = moveSecretToEnv(req.body);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/scan-uploaded", async (req, res) => {
  try {
    const { files } = req.body;
    const report = await scanUploadedFiles(files || []);
    res.json(report);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/ai-review", async (req, res) => {
  try {
    const { folderPath, relPath, provider, model, code } = req.body; // <-- make sure "model" is here
    const fullPath = code ? null : path.join(folderPath, relPath);
    const review = await analyzeFileWithAI(fullPath, provider, model || "gemini-3.5-flash-lite", code || null);
    res.json(review);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/pick-folder", (req, res) => {
  const psScript = `
    Add-Type -AssemblyName System.Windows.Forms
    $form = New-Object System.Windows.Forms.Form
    $form.TopMost = $true
    $form.StartPosition = 'CenterScreen'
    $form.Opacity = 0
    $form.ShowInTaskbar = $false
    $form.Show()
    $form.Activate()

    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = "Select a project folder to scan"
    if ($dialog.ShowDialog($form) -eq "OK") {
      Write-Output $dialog.SelectedPath
    }
    $form.Close()
    $form.Dispose()
  `;

  execFile("powershell", ["-NoProfile", "-STA", "-Command", psScript], (err, stdout) => {
    if (err) return res.status(500).json({ error: "Could not open folder picker." });
    res.json({ folderPath: stdout.trim() });
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`CodePulse running at http://localhost:${PORT}`);
});