import { useState, useCallback } from 'react';
import { AudioTrack, AudioProcessingConfig, ProcessingStatus, StatusMessage } from '../types';
import { exportBufferToWav, detectSilences } from '../utils/audioUtils';

// Define the AudioContext constructor type
type AudioContextType = typeof AudioContext;
// Cast window.webkitAudioContext as any to avoid TypeScript error
const AudioContextClass: AudioContextType = (window.AudioContext || (window as any).webkitAudioContext);

const MOTIVATIONAL_MESSAGES = [
  'Analizando las ondas sonoras... 🎵',
  'Detectando los momentos de silencio... 🔍',
  'Separando las canciones con precisión... ✨',
  'Casi listo, puliendo los detalles... 🎸',
  'Preparando tus pistas... 🎼'
];

export const useAudioProcessor = () => {
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [status, setStatus] = useState<ProcessingStatus>({
    isProcessing: false,
    currentMessage: '',
    messageHistory: []
  });

  const updateStatus = (message: string) => {
    setStatus(prev => {
      const newMessage: StatusMessage = {
        text: message,
        timestamp: Date.now()
      };
      
      return {
        isProcessing: true,
        currentMessage: message,
        messageHistory: [...prev.messageHistory, newMessage]
      };
    });
  };

  const processAudio = useCallback(async (file: File, config: AudioProcessingConfig) => {
    try {
      setStatus({
        isProcessing: true,
        currentMessage: 'Decodificando audio...',
        messageHistory: [{
          text: 'Decodificando audio...',
          timestamp: Date.now()
        }]
      });
      setTracks([]);

      const arrayBuffer = await file.arrayBuffer();
      const audioCtx = new AudioContextClass();
      
      // Show a random motivational message while decoding
      updateStatus(MOTIVATIONAL_MESSAGES[Math.floor(Math.random() * MOTIVATIONAL_MESSAGES.length)]);
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      updateStatus('Analizando silencios...');
      const channelData = audioBuffer.getChannelData(0);
      const silences = detectSilences(
        channelData,
        audioBuffer.sampleRate,
        config.silenceThreshold,
        config.silenceDuration
      );

      updateStatus('Determinando puntos de corte...');
      const cuts = [0, ...silences.map(s => s.end)];
      if (cuts[cuts.length - 1] < channelData.length) {
        cuts.push(channelData.length);
      }

      updateStatus('Extrayendo canciones...');
      const newTracks: AudioTrack[] = [];
      const totalTracks = cuts.length - 1;

      for (let i = 0; i < cuts.length - 1; i++) {
        const start = cuts[i];
        const end = cuts[i + 1];

        // Show random motivational message every few tracks
        if (i % 2 === 0) {
          updateStatus(MOTIVATIONAL_MESSAGES[Math.floor(Math.random() * MOTIVATIONAL_MESSAGES.length)]);
        }

        // Ignorar fragmentos muy cortos (<5s)
        if ((end - start) / audioBuffer.sampleRate < 5) continue;

        const length = end - start;
        const newBuffer = audioCtx.createBuffer(
          audioBuffer.numberOfChannels,
          length,
          audioBuffer.sampleRate
        );

        for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
          newBuffer.copyToChannel(
            audioBuffer.getChannelData(ch).slice(start, end),
            ch
          );
        }

        // Create a promise for the blob creation and URL generation
        const blob = await exportBufferToWav(newBuffer);
        const url = URL.createObjectURL(blob);

        newTracks.push({
          buffer: newBuffer,
          blob,
          url,
          index: i
        });

        updateStatus(`Preparando pista ${i + 1} de ${totalTracks}...`);
      }

      // Only update tracks and status after all processing is complete
      setTracks(newTracks);
      
      // Small delay before showing completion message to ensure UI updates are visible
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const completionMessage = `¡Listo! Se han extraído ${newTracks.length} pistas.`;
      setStatus(prev => ({
        isProcessing: false,
        currentMessage: completionMessage,
        messageHistory: [...prev.messageHistory, {
          text: completionMessage,
          timestamp: Date.now()
        }]
      }));

      return newTracks;
    } catch (error) {
      console.error('Error al procesar el audio:', error);
      const errorMessage = 'Error al procesar el audio';
      setStatus(prev => ({
        isProcessing: false,
        currentMessage: errorMessage,
        messageHistory: [...prev.messageHistory, {
          text: errorMessage,
          timestamp: Date.now()
        }]
      }));
      throw error;
    }
  }, []);

  const removeTrack = useCallback((index: number) => {
    setTracks(prev => {
      const newTracks = prev.filter(track => track.index !== index);
      if (newTracks.length === 0) {
        setStatus({
          isProcessing: false,
          currentMessage: 'Todas las canciones han sido eliminadas.',
          messageHistory: []
        });
      }
      return newTracks;
    });
  }, []);

  const cleanup = useCallback(() => {
    tracks.forEach(track => {
      if (track.url) {
        URL.revokeObjectURL(track.url);
      }
    });
    setTracks([]);
    setStatus({
      isProcessing: false,
      currentMessage: '',
      messageHistory: []
    });
  }, [tracks]);

  return {
    tracks,
    setTracks,
    status,
    processAudio,
    removeTrack,
    cleanup
  };
}; 