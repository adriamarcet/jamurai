import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useAudioProcessor } from './hooks/useAudioProcessor';
import { AudioTrack as AudioTrackComponent } from './components/AudioTrack';
import { AudioTrack } from './types';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';

export const App: React.FC = () => {
  const [originalFileName, setOriginalFileName] = useState('');
  const { tracks, setTracks, status, processAudio, removeTrack, cleanup } = useAudioProcessor();
  const [config, setConfig] = useState({
    silenceThreshold: -20,
    silenceDuration: 1000
  });
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const tracksHeaderRef = useRef<HTMLDivElement>(null);
  const [isHeaderFixed, setIsHeaderFixed] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (tracksHeaderRef.current) {
        const headerRect = tracksHeaderRef.current.getBoundingClientRect();
        setIsHeaderFixed(headerRect.top <= 0);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setOriginalFileName(file.name.split('.')[0]);
    } else {
      setOriginalFileName('');
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (dropZoneRef.current) {
      dropZoneRef.current.classList.add('border-blue-500');
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    if (dropZoneRef.current) {
      dropZoneRef.current.classList.remove('border-blue-500');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (dropZoneRef.current) {
      dropZoneRef.current.classList.remove('border-blue-500');
    }
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('audio/')) {
      setOriginalFileName(file.name.split('.')[0]);
      const fileInput = document.getElementById('audioFile') as HTMLInputElement;
      if (fileInput) {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        fileInput.files = dataTransfer.files;
      }
    }
  };

  const handleProcess = async () => {
    const fileInput = document.getElementById('audioFile') as HTMLInputElement;
    const file = fileInput.files?.[0];
    if (!file) {
      alert('Por favor, selecciona un archivo de audio.');
      return;
    }

    try {
      await processAudio(file, config);
    } catch (error) {
      console.error('Error al procesar el audio:', error);
    }
  };

  const handleTrackNameChange = (index: number, newName: string) => {
    setTracks((prevTracks: AudioTrack[]) => 
      prevTracks.map((track: AudioTrack) => 
        track.index === index 
          ? { ...track, customName: newName }
          : track
      )
    );
  };

  const handleDownloadAll = async () => {
    if (tracks.length === 0) {
      alert('No hay canciones para descargar.');
      return;
    }

    const zip = new JSZip();
    const zipFilename = `SplitterJams_${originalFileName}.zip`;

    try {
      for (const track of tracks) {
        if (track.blob) {
          const trackFileName = track.customName || `${originalFileName}_cut${track.index + 1}`;
          zip.file(`${trackFileName}.wav`, track.blob);
        }
      }

      const content = await zip.generateAsync({ type: 'blob' });
      saveAs(content, zipFilename);
    } catch (error) {
      console.error('Error al crear el archivo ZIP:', error);
      alert('Error al descargar las canciones. Inténtalo de nuevo.');
    }
  };

  const handleReset = useCallback(() => {
    const fileInput = document.getElementById('audioFile') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
    setOriginalFileName('');
    cleanup();
  }, [cleanup]);

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-blue-900">
      {/* Header */}
      <header>
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-center">
            <div className="relative">
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gray-400 dark:via-gray-600 to-transparent"></div>
              <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-gray-400 dark:via-gray-600 to-transparent"></div>
              <div className="relative px-4 py-2">
                <h1 className="text-2xl font-bold font-['BIZ_UDPMincho'] text-gray-900 dark:text-white">
                  <span className="relative inline-block">
                    <span className="relative z-10">Jamurai</span>
                    <div className="absolute -top-1 left-0 right-0 h-px bg-gray-400/30 dark:bg-gray-600/30"></div>
                    <div className="absolute -bottom-1 left-0 right-0 h-px bg-gray-400/30 dark:bg-gray-600/30"></div>
                  </span>
                </h1>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow container mx-auto px-4 pb-8">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-4xl md:text-6xl font-bold text-center mb-8 font-['BIZ_UDPMincho'] text-gray-900 dark:text-white leading-tight tracking-tight">
            Cut your long audio tracks <del className="text-blue-600 dark:text-blue-400 decoration-[3px]">with</del> by <span className="text-blue-600 dark:text-blue-400">Silence</span>
          </h2>
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-xl p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Drop Zone */}
              <div
                ref={dropZoneRef}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className="relative min-h-[400px] border-4 border-dashed border-gray-300 dark:border-gray-700 rounded-xl transition-all duration-300 hover:border-blue-500 dark:hover:border-blue-500"
              >
                <input
                  type="file"
                  id="audioFile"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleFileChange}
                  aria-label="Seleccionar archivo de audio"
                />
                <label
                  htmlFor="audioFile"
                  className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer p-8"
                >
                  {!originalFileName ? (
                    <>
                      <div className="w-20 h-20 mb-6 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          className="h-10 w-10 text-blue-600 dark:text-blue-400"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          role="img"
                          aria-label="Icono de archivo de audio"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                        </svg>
                      </div>
                      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2 text-center">
                        Arrastra tu archivo de audio aquí
                      </h2>
                      <p className="text-gray-600 dark:text-gray-400 text-center max-w-md">
                        o haz clic para seleccionar un archivo de audio largo (ej: ensayo) y lo dividiremos en canciones automáticamente.
                      </p>
                    </>
                  ) : (
                    <div className="text-center">
                      <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-green-100 dark:bg-green-900 flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-green-600 dark:text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" role="img" aria-label="Icono de archivo seleccionado">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                      <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                        {originalFileName}
                      </h3>
                      <p className="text-gray-600 dark:text-gray-400">
                        Archivo seleccionado correctamente
                      </p>
                    </div>
                  )}
                </label>
              </div>

              {/* Configuration Panel */}
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-6">
                    Configuración
                  </h3>
                  <div className="space-y-6">
                    <div>
                      <div className="flex justify-between items-center mb-2">
                        <label className="text-sm font-medium text-gray-700 dark:text-gray-300" htmlFor="silenceThreshold">
                          Umbral de silencio
                        </label>
                        <span className="text-sm text-gray-600 dark:text-gray-400">
                          {config.silenceThreshold} dB
                        </span>
                      </div>
                      <input
                        id="silenceThreshold"
                        type="range"
                        min="-60"
                        max="-20"
                        step="10"
                        value={config.silenceThreshold}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            silenceThreshold: parseInt(e.target.value)
                          }))
                        }
                        className="w-full h-2 bg-gray-200 dark:bg-gray-700 rounded-full appearance-none cursor-pointer"
                        aria-label="Ajustar umbral de silencio"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2" htmlFor="silenceDuration">
                        Duración mínima de silencio
                      </label>
                      <input
                        id="silenceDuration"
                        type="number"
                        value={config.silenceDuration}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            silenceDuration: parseInt(e.target.value)
                          }))
                        }
                        min="1000"
                        max="10000"
                        step="100"
                        className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900 dark:text-white"
                        aria-label="Ajustar duración mínima de silencio"
                      />
                      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                        Milisegundos (1000 ms = 1 segundo)
                      </p>
                    </div>
                  </div>
                </div>
                {originalFileName && (
                  <div className="mt-8 space-y-4">
                    <button
                      onClick={handleProcess}
                      disabled={status.isProcessing}
                      className="w-full px-8 py-4 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-lg"
                      aria-label={status.isProcessing ? "Procesando audio" : "Procesar audio"}
                    >
                      <span className="flex items-center justify-center">
                        {status.isProcessing ? (
                          <>
                            <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" role="img" aria-label="Indicador de carga">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Procesando...
                          </>
                        ) : (
                          'Procesar Audio'
                        )}
                      </span>
                    </button>
                    <a
                      href="https://ko-fi.com/jamurai"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center px-8 py-4 bg-[#FF5E5B] text-white rounded-xl hover:bg-[#FF4642] transition focus:outline-none focus:ring-2 focus:ring-[#FF5E5B] focus:ring-offset-2 font-medium text-lg"
                    >
                      <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M23.881 8.948c-.773-4.085-4.859-4.593-4.859-4.593H.723c-.604 0-.679.798-.679.798s-.082 7.324-.022 11.822c.164 2.424 2.586 2.672 2.586 2.672s8.267-.023 11.966-.049c2.438-.426 2.683-2.566 2.658-3.734 4.352.24 7.422-2.831 6.649-6.916zm-11.062 3.511c-1.246 1.453-4.011 3.976-4.011 3.976s-.121.119-.31.023c-.076-.057-.108-.09-.108-.09-.443-.441-3.368-3.049-4.034-3.954-.709-.965-1.041-2.7-.091-3.71.951-1.01 3.005-1.086 4.363.407 0 0 1.565-1.782 3.468-.963 1.904.82 1.832 3.011.723 4.311zm6.173.478c-.928.116-1.682.028-1.682.028V7.284h1.77s1.971.551 1.971 2.638c0 1.913-.985 2.667-2.059 3.015z" fill="currentColor"/>
                      </svg>
                      Apóyanos en Ko-fi
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Processing Status */}
          {status.isProcessing && (
            <div className="mt-8 bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-xl p-6 shadow-lg">
              <div className="space-y-4">
                <div className="flex items-center justify-center">
                  <div className="relative">
                    <div className="w-16 h-16">
                      <svg className="animate-spin" viewBox="0 0 24 24" role="progressbar" aria-valuetext={`${Math.round((tracks.length / (tracks.length + 1)) * 100)}% completado`}>
                        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                        />
                      </svg>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-sm font-medium text-blue-600 dark:text-blue-400">
                        {Math.round((tracks.length / (tracks.length + 1)) * 100)}%
                      </span>
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <p className="text-lg font-medium text-center text-gray-900 dark:text-white" role="status" aria-live="polite">
                    {status.currentMessage}
                  </p>
                  <div className="space-y-0.5">
                    {status.messageHistory.slice(0, -1).reverse().map((msg, idx) => (
                      <p
                        key={msg.timestamp}
                        className="text-sm text-center text-gray-600 dark:text-gray-400 transition-opacity"
                        style={{
                          opacity: Math.max(0.2, 1 - (idx * 0.2))
                        }}
                      >
                        {msg.text}
                      </p>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tracks List */}
          {tracks.length > 0 && (
            <div className="mt-8 space-y-6">
              <div ref={tracksHeaderRef}>
                <div 
                  className={`py-4 transition-all duration-300 ${
                    isHeaderFixed ? 'fixed top-0 left-0 right-0 z-10 shadow-lg bg-white/90 dark:bg-gray-900/90 backdrop-blur-sm' : ''
                  }`}
                >
                  <div className="container mx-auto px-4">
                    <div className="max-w-4xl mx-auto flex items-center justify-between">
                      <h3 className="text-xl font-semibold text-gray-900 dark:text-white">
                        Jamurai cuts: {tracks.length}
                      </h3>
                      <div className="flex gap-3">
                        <button
                          onClick={handleDownloadAll}
                          className="inline-flex items-center px-4 py-2 bg-green-600 text-white rounded-full hover:bg-green-700 transition focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" role="img" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          Descargar Todas
                        </button>
                        <button
                          onClick={handleReset}
                          className="inline-flex items-center px-4 py-2 bg-gray-200 text-gray-800 rounded-full hover:bg-gray-300 transition focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" role="img" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                          Resetear
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                {/* Add a spacer div when the header is fixed to prevent content jump */}
                {isHeaderFixed && (
                  <div className="h-[72px]"></div>
                )}
              </div>
              <div className="grid gap-4">
                {tracks.map((track) => (
                  <AudioTrackComponent
                    key={track.index}
                    track={track}
                    originalFileName={originalFileName}
                    onDelete={removeTrack}
                    onNameChange={handleTrackNameChange}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white/80 dark:bg-gray-900/80 backdrop-blur-md">
        <div className="container mx-auto px-4 py-4">
          <p className="text-center text-sm text-gray-600 dark:text-gray-400">
            Desarrollado con ❤️ para músicos
          </p>
        </div>
      </footer>
    </div>
  );
}; 