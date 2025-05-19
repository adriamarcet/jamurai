document.getElementById('silenceThreshold').addEventListener('input', function(e) {
  document.getElementById('thresholdValue').textContent = `${e.target.value} dB`;
});

document.getElementById('processBtn').addEventListener('click', processAudio);

async function processAudio() {
  const fileInput = document.getElementById('audioFile');
  const file = fileInput.files[0];
  
  if (!file) {
    alert("¡Sube un archivo de audio primero!");
    return;
  }
  
  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const arrayBuffer = await file.arrayBuffer();
  const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
  
  // Parámetros ajustables
  const silenceThreshold = parseFloat(document.getElementById('silenceThreshold').value);
  const minSilenceDuration = parseFloat(document.getElementById('silenceDuration').value);
  
  // Detección de silencios (simplificada)
  const songs = splitAudioBySilence(audioBuffer, silenceThreshold, minSilenceDuration);
  
  // Mostrar resultados
  const songList = document.getElementById('songList');
  songList.innerHTML = '';
  
  songs.forEach((song, index) => {
    const songItem = document.createElement('div');
    songItem.className = 'song-item';
    songItem.innerHTML = `
      <strong>Canción ${index + 1}</strong> (${(song.duration).toFixed(2)} segundos)
      <audio controls src="${song.url}"></audio>
      <a href="${song.url}" download="ensayo_idea${index + 1}.mp3">Descargar</a>
    `;
    songList.appendChild(songItem);
  });
}

function splitAudioBySilence(audioBuffer, thresholdDb, minSilenceMs) {
  // Implementación básica: usar Web Audio API para analizar silencios
  // (Ejemplo simplificado; en producción usa librerías como pydub/pyaudio.js)
  const channels = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const minSilenceSamples = (minSilenceMs / 1000) * sampleRate;
  
  let songs = [];
  let lastSilenceEnd = 0;
  
  for (let i = 0; i < channels.length; i++) {
    if (Math.abs(channels[i]) * 100 < Math.pow(10, thresholdDb / 20)) {
      // Silencio detectado
      if (i - lastSilenceEnd > minSilenceSamples) {
        // Cortar el segmento como canción
        const start = lastSilenceEnd / sampleRate;
        const end = i / sampleRate;
        songs.push({ start, end, duration: end - start });
      }
      lastSilenceEnd = i;
    }
  }
  
  // Convertir segmentos a archivos descargables (simulado)
  return songs.map(song => ({
    ...song,
    url: URL.createObjectURL(new Blob([audioBuffer], { type: 'audio/mp3' })) // Mock
  }));
}