import { createIcons, UploadCloud, ShieldCheck, Download, Trash2, Scissors, Play, Pause, RotateCcw, Volume2 } from 'lucide';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.js';
import JSZip from 'jszip';
import { AudioEngine } from './audioEngine.js';

// Initialize Lucide icons
createIcons({ icons: { UploadCloud, ShieldCheck, Download, Trash2, Scissors, Play, Pause, RotateCcw } });

const appState = {
  engine: new AudioEngine(),
  file: null,
  chunks: [],
  waveSurfers: []
};

// DOM Elements
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const uploadSection = document.getElementById('upload-section');
const editorSection = document.getElementById('editor-section');
const statusText = document.getElementById('status-text');
const controlsPanel = document.getElementById('controls');
const chunksContainer = document.getElementById('chunks-container');
const exportPanel = document.getElementById('export-panel');
const downloadAllBtn = document.getElementById('download-all-btn');
const resetBtn = document.getElementById('reset-btn');
const thresholdInput = document.getElementById('threshold');
const durationInput = document.getElementById('min-duration');
const thresholdVal = document.getElementById('threshold-val');
const durationVal = document.getElementById('duration-val');
const reprocessBtn = document.getElementById('reprocess-btn');

// --- Events ---

dropZone.onclick = () => fileInput.click();
fileInput.onchange = (e) => handleFile(e.target.files[0]);

dropZone.ondragover = (e) => { e.preventDefault(); dropZone.classList.add('dragover'); };
dropZone.ondragleave = () => dropZone.classList.remove('dragover');
dropZone.ondrop = (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  handleFile(e.dataTransfer.files[0]);
};

thresholdInput.oninput = (e) => thresholdVal.textContent = `${e.target.value}dB`;
durationInput.oninput = (e) => durationVal.textContent = `${e.target.value}ms`;

reprocessBtn.onclick = () => runDetection();
downloadAllBtn.onclick = () => downloadZip();
resetBtn.onclick = () => location.reload(); // Simple reset for now

// --- Logic ---

async function handleFile(file) {
  if (!file) return;

  appState.file = file;
  
  uploadSection.classList.remove('active');
  editorSection.classList.add('active');
  resetBtn.hidden = false;
  
  runDetection();
}

async function runDetection() {
  statusText.textContent = "Analyzing audio frequencies with Samurai Precision...";
  document.getElementById('processing-status').classList.remove('hidden');
  controlsPanel.classList.add('hidden');
  chunksContainer.innerHTML = '';
  appState.chunks = [];
  appState.waveSurfers.forEach(ws => ws.destroy());
  appState.waveSurfers = [];

  const threshold = Number(thresholdInput.value);
  const minDuration = Number(durationInput.value) / 1000;

  const cuts = await appState.engine.detectSilences(appState.file, threshold, minDuration);
  
  if (cuts.length === 0) {
    statusText.textContent = "No silences detected. Try adjusting the threshold.";
    controlsPanel.classList.remove('hidden');
    return;
  }

  document.getElementById('processing-status').classList.add('hidden');
  controlsPanel.classList.remove('hidden');
  exportPanel.classList.remove('hidden');

  cuts.forEach((cut, i) => addChunk(cut, i));
}

function addChunk(cut, index) {
  const chunkId = `chunk-${index}`;
  const chunkEl = document.createElement('div');
  chunkEl.className = 'chunk-item';
  chunkEl.id = chunkId;
  
  chunkEl.innerHTML = `
    <div class="chunk-header">
      <div class="chunk-info">
        <span class="chunk-index weight-bold">#${index + 1}</span>
        <span class="chunk-time text-muted">${formatTime(cut.start)} - ${formatTime(cut.end)}</span>
      </div>
      <div class="chunk-actions">
        <button class="btn btn-outline btn-sm download-individual" title="Download this cut">
           <i data-lucide="download"></i>
        </button>
        <button class="btn btn-outline btn-sm delete-chunk" title="Delete">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
    <div class="chunk-waveform" id="ws-${chunkId}"></div>
    
    <div class="chunk-player-bar">
      <div class="player-controls">
        <button class="btn btn-primary btn-sm play-btn">Play</button>
        
        <input type="range" class="progress-slider" value="0" min="0" max="100" step="0.1">
        <div class="time-display">
          <span class="current-time">0:00</span> / <span class="total-time">0:00</span>
        </div>

        <div class="volume-container">
          <i data-lucide="volume-2" class="volume-icon"></i>
          <input type="range" class="volume-slider" value="100" min="0" max="100" step="1">
        </div>
      </div>
    </div>
  `;

  chunksContainer.appendChild(chunkEl);
  createIcons({ icons: { Trash2, Download, Volume2 } });

  // Initialize WaveSurfer for this chunk
  const ws = WaveSurfer.create({
    container: `#ws-${chunkId}`,
    waveColor: '#333',
    progressColor: '#e63946',
    cursorColor: '#fff',
    height: 80,
    barWidth: 2,
    barGap: 1,
    url: URL.createObjectURL(appState.file)
  });

  const regions = ws.registerPlugin(RegionsPlugin.create());
  
  ws.on('ready', () => {
    ws.zoom(10);
    const region = regions.addRegion({
      start: cut.start,
      end: cut.end,
      color: 'rgba(230, 57, 70, 0.2)',
      drag: true,
      resize: true
    });
    
    appState.chunks.push({ 
      id: chunkId, 
      region, 
      ws, 
      playBtn: chunkEl.querySelector('.play-btn'),
      slider: chunkEl.querySelector('.progress-slider'),
      currentTimeEl: chunkEl.querySelector('.current-time'),
      totalTimeEl: chunkEl.querySelector('.total-time')
    });
    
    ws.setTime(cut.start);
    chunkEl.querySelector('.total-time').textContent = formatTime(cut.end - cut.start);
  });

  // Player Elements
  const playBtn = chunkEl.querySelector('.play-btn');
  const progressSlider = chunkEl.querySelector('.progress-slider');
  const currentTimeEl = chunkEl.querySelector('.current-time');
  const volumeSlider = chunkEl.querySelector('.volume-slider');

  // Sync WaveSurfer with Slider
  ws.on('audioprocess', () => {
    const chunkData = appState.chunks.find(c => c.id === chunkId);
    if (!chunkData) return;
    
    const duration = chunkData.region.end - chunkData.region.start;
    const current = ws.getCurrentTime() - chunkData.region.start;
    const percent = (current / duration) * 100;
    
    progressSlider.value = percent;
    currentTimeEl.textContent = formatTime(Math.max(0, current));
    
    if (ws.getCurrentTime() >= chunkData.region.end) {
      ws.pause();
      ws.setTime(chunkData.region.start);
      playBtn.textContent = 'Play';
      progressSlider.value = 0;
      currentTimeEl.textContent = '0:00';
    }
  });

  progressSlider.oninput = () => {
    const chunkData = appState.chunks.find(c => c.id === chunkId);
    const duration = chunkData.region.end - chunkData.region.start;
    const newTime = chunkData.region.start + (progressSlider.value / 100) * duration;
    ws.setTime(newTime);
  };

  volumeSlider.oninput = () => {
    ws.setVolume(volumeSlider.value / 100);
  };

  // Exclusive Playback logic
  const stopOthers = () => {
    appState.chunks.forEach(c => {
      if (c.id !== chunkId && c.ws.isPlaying()) {
        c.ws.pause();
        c.playBtn.textContent = 'Play';
      }
    });
  };

  ws.on('play', stopOthers);

  // Buttons Logic
  playBtn.onclick = () => {
    const chunkData = appState.chunks.find(c => c.id === chunkId);
    if (ws.isPlaying()) {
      ws.pause();
      playBtn.textContent = 'Play';
    } else {
      stopOthers();
      // Ensure we start within the region
      if (ws.getCurrentTime() < chunkData.region.start || ws.getCurrentTime() >= chunkData.region.end) {
        ws.setTime(chunkData.region.start);
      }
      ws.play();
      playBtn.textContent = 'Pause';
    }
  };

  chunkEl.querySelector('.delete-chunk').onclick = () => {
    chunkEl.remove();
    appState.chunks = appState.chunks.filter(c => c.id !== chunkId);
    if (appState.chunks.length === 0) exportPanel.classList.add('hidden');
  };

  chunkEl.querySelector('.download-individual').onclick = async () => {
    const chunkData = appState.chunks.find(c => c.id === chunkId);
    const downloadBtn = chunkEl.querySelector('.download-individual');
    downloadBtn.disabled = true;
    downloadBtn.innerHTML = '<div class="spinner" style="width:1rem; height:1rem; margin:0"></div>';

    try {
      statusText.textContent = "Preparing WAV download...";
      const { start, end } = chunkData.region;
      const result = await appState.engine.extractChunk(appState.file, start, end, index, appState.file.name);
      
      const link = document.createElement('a');
      link.href = URL.createObjectURL(result.blob);
      link.download = result.name;
      link.click();
    } catch (err) {
      console.error(err);
      alert('Download failed.');
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = '<i data-lucide="download"></i>';
      createIcons({ icons: { Download } });
    }
  };

  appState.waveSurfers.push(ws);
}

async function downloadZip() {
  const zip = new JSZip();
  downloadAllBtn.disabled = true;
  downloadAllBtn.innerHTML = '<div class="spinner" style="width:1.2rem; height:1.2rem; margin:0"></div> Preparing...';

  try {
    statusText.textContent = "Preparing WAV exports...";
    downloadAllBtn.innerHTML = '<div class="spinner" style="width:1.2rem; height:1.2rem; margin:0"></div> Exporting...';
    
    for (let i = 0; i < appState.chunks.length; i++) {
      const chunk = appState.chunks[i];
      const { start, end } = chunk.region;
      const result = await appState.engine.extractChunk(appState.file, start, end, i, appState.file.name);
      zip.file(result.name, result.blob);
    }

    const content = await zip.generateAsync({ type: 'blob' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(content);
    link.download = `JAMurai_Export_${new Date().toISOString().slice(0,10)}.zip`;
    link.click();
  } catch (err) {
    console.error(err);
    alert('Export failed. Check console for details.');
  } finally {
    downloadAllBtn.disabled = false;
    downloadAllBtn.innerHTML = '<i data-lucide="download"></i> Download All as ZIP';
    createIcons({ icons: { Download } });
  }
}

function formatTime(seconds) {
  const roundedSeconds = Math.round(Math.max(0, seconds) * 10) / 10;
  const minutes = Math.floor(roundedSeconds / 60);
  const remainingSeconds = roundedSeconds - minutes * 60;
  const wholeSeconds = Math.floor(remainingSeconds);
  const tenths = Math.round((remainingSeconds - wholeSeconds) * 10);

  return `${minutes}:${wholeSeconds.toString().padStart(2, '0')}.${tenths}`;
}
