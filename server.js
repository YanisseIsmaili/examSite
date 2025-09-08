const express = require('express');
const puppeteer = require('puppeteer');
const fs = require('fs').promises;
const path = require('path');
const simpleGit = require('simple-git');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const PORT = process.env.PORT || 3000;
const git = simpleGit();
const GITHUB_REPO_PATH = './submissions';
const PDF_OUTPUT_DIR = './pdfs';

// Middleware
app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));
app.use(express.static('public'));

// Cr√©er les dossiers n√©cessaires
async function createDirectories() {
    try {
        await fs.mkdir(PDF_OUTPUT_DIR, { recursive: true });
        await fs.mkdir(GITHUB_REPO_PATH, { recursive: true });
        await fs.mkdir('./logs', { recursive: true });
        console.log('Ì≥Å Dossiers cr√©√©s avec succ√®s');
    } catch (error) {
        console.error('‚ùå Erreur cr√©ation dossiers:', error);
    }
}

// Fonction de logging
async function log(message, level = 'INFO') {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] [${level}] ${message}`;
    console.log(logMessage);
    
    try {
        await fs.appendFile('./logs/server.log', logMessage + '\n');
    } catch (err) {
        console.error('Erreur √©criture log:', err);
    }
}

// Fonction pour g√©n√©rer le PDF
async function generatePDF(submissions, outputPath) {
    await log(`G√©n√©ration PDF pour ${submissions.length} soumissions`);
    
    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    
    const page = await browser.newPage();
    
    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Rapport des soumissions Go</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .header { text-align: center; margin-bottom: 30px; padding: 20px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; border-radius: 10px; }
        .header h1 { margin: 0 0 10px 0; font-size: 2.5rem; }
        .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin: 20px 0; }
        .summary-item { background: rgba(255,255,255,0.2); padding: 15px; border-radius: 8px; text-align: center; }
        .summary-number { font-size: 2rem; font-weight: bold; display: block; }
        .submission { margin-bottom: 30px; page-break-inside: avoid; background: white; border-radius: 10px; box-shadow: 0 5px 15px rgba(0,0,0,0.1); overflow: hidden; }
        .student-info { background: #f8f9ff; padding: 20px; border-bottom: 3px solid #5b86e5; }
        .student-name { font-size: 1.5rem; font-weight: bold; color: #333; margin-bottom: 10px; }
        .exercise-title { color: #5b86e5; font-weight: bold; font-size: 1.2rem; margin: 5px 0; }
        .timestamp { color: #666; font-size: 0.9rem; }
        .code-header { background: #2d2d30; color: #cccccc; padding: 10px 20px; font-family: monospace; }
        .code-block { background: #1e1e1e; color: #d4d4d4; padding: 20px; font-family: monospace; white-space: pre-wrap; font-size: 12px; }
        @media print { .submission { page-break-after: always; } }
    </style>
</head>
<body>
    <div class="header">
        <h1>Ì∞π Rapport des Exercices Go</h1>
        <div class="summary">
            <div class="summary-item"><span class="summary-number">${submissions.length}</span>Soumissions</div>
            <div class="summary-item"><span class="summary-number">${new Set(submissions.map(s => s.firstName + ' ' + s.lastName)).size}</span>√âl√®ves</div>
            <div class="summary-item"><span class="summary-number">${new Set(submissions.map(s => s.exerciseTitle)).size}</span>Exercices</div>
            <div class="summary-item"><span class="summary-number">${new Date().toLocaleDateString('fr-FR')}</span>Date</div>
        </div>
        <p>G√©n√©r√© le ${new Date().toLocaleString('fr-FR')}</p>
    </div>
    
    ${submissions.map((sub, index) => `
        <div class="submission">
            <div class="student-info">
                <div class="student-name">Ì±§ ${sub.firstName} ${sub.lastName}</div>
                <div class="exercise-title">Ì≥ö ${sub.exerciseTitle}</div>
                <div class="timestamp">‚è∞ ${sub.timestamp}</div>
            </div>
            <div class="code-header">Ì≥Ñ main.go</div>
            <div class="code-block">${sub.code}</div>
        </div>
    `).join('')}
</body>
</html>`;
    
    await page.setContent(htmlContent);
    await page.pdf({
        path: outputPath,
        format: 'A4',
        printBackground: true,
        margin: { top: '20mm', right: '15mm', bottom: '20mm', left: '15mm' }
    });
    
    await browser.close();
    await log(`PDF g√©n√©r√©: ${outputPath}`);
}

// Fonction Git
async function pushToGitHub(pdfPath, submissions) {
    try {
        await log('Envoi vers GitHub...');
        
        const fileName = path.basename(pdfPath);
        const gitFilePath = path.join(GITHUB_REPO_PATH, fileName);
        
        await fs.copyFile(pdfPath, gitFilePath);
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const metadataPath = path.join(GITHUB_REPO_PATH, `metadata_${timestamp}.json`);
        await fs.writeFile(metadataPath, JSON.stringify({
            generatedAt: new Date().toISOString(),
            submissionsCount: submissions.length,
            fileName: fileName,
            students: submissions.map(s => ({
                name: `${s.firstName} ${s.lastName}`,
                exercise: s.exerciseTitle,
                timestamp: s.timestamp
            }))
        }, null, 2));
        
        await git.cwd(GITHUB_REPO_PATH);
        await git.add('.');
        await git.commit(`Ì≥Ñ Rapport ${submissions.length} soumissions - ${new Date().toLocaleString('fr-FR')}`);
        await git.push('origin', 'main');
        
        await log('‚úÖ Envoy√© sur GitHub');
        return true;
    } catch (error) {
        await log(`‚ùå Erreur Git: ${error.message}`, 'ERROR');
        return false;
    }
}

// Routes API
app.post('/api/generate-pdf', async (req, res) => {
    try {
        const { submissions } = req.body;
        
        if (!submissions || submissions.length === 0) {
            return res.status(400).json({ error: 'Aucune soumission' });
        }
        
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const pdfFileName = `rapport-go-${timestamp}.pdf`;
        const pdfPath = path.join(PDF_OUTPUT_DIR, pdfFileName);
        
        await generatePDF(submissions, pdfPath);
        const success = await pushToGitHub(pdfPath, submissions);
        
        if (success) {
            res.json({ 
                success: true, 
                message: 'PDF g√©n√©r√© et envoy√© sur GitHub',
                fileName: pdfFileName,
                submissionsCount: submissions.length
            });
        } else {
            res.status(500).json({ error: 'Erreur envoi GitHub' });
        }
    } catch (error) {
        await log(`Erreur: ${error.message}`, 'ERROR');
        res.status(500).json({ error: 'Erreur g√©n√©ration PDF' });
    }
});

app.get('/api/download-pdf/:filename', (req, res) => {
    const filePath = path.join(PDF_OUTPUT_DIR, req.params.filename);
    res.download(filePath);
});

app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// D√©marrage
app.listen(PORT, async () => {
    await createDirectories();
    await log(`Ì∫Ä Serveur d√©marr√© sur http://localhost:${PORT}`);
    console.log('ÌæØ Plateforme Go op√©rationnelle!');
    console.log('Ìºê Ouvrez: http://localhost:3000');
});
