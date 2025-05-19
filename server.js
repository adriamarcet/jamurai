const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const app = express();
const upload = multer({ dest: 'uploads/' });

app.post('/process-audio', upload.single('audio'), (req, res) => {
  // Aquí usarías librerías como `ffmpeg` o `sox` para procesar el audio
  // Ejemplo ficticio:
  const songs = [
    { name: 'ensayo_idea1.mp3', url: '/processed/idea1.mp3' },
    { name: 'ensayo_idea2.mp3', url: '/processed/idea2.mp3' }
  ];
  res.json({ songs });
});

app.listen(3000, () => {
  console.log('Servidor en http://localhost:3000');
});