import React, { useRef, useEffect, useState } from 'react';

interface AudioVisualizerProps {
  audioSrc: string | null; // URL of the audio file
  width?: number;
  height?: number;
  waveColor?: string;
  backgroundColor?: string;
  currentTime?: number; // Current playback time in seconds
  duration?: number;    // Total duration of audio in seconds
  onSeek?: (seekTime: number) => void; // Callback when user clicks to seek
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  audioSrc,
  width = 600, // Default width
  height = 100, // Default height
  waveColor = 'rgb(0, 255, 127)', // Default bright green wave, similar to image
  backgroundColor = 'rgb(25, 75, 125)', // Default dark blue background, similar to image
  currentTime = 0,
  duration = 0,
  onSeek,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [normalizedData, setNormalizedData] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!audioSrc) {
      setNormalizedData([]);
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // Ensure canvas is scaled correctly before clearing
          const dpr = window.devicePixelRatio || 1;
          const logicalWidth = canvas.width / dpr;
          const logicalHeight = canvas.height / dpr;
          ctx.clearRect(0, 0, logicalWidth, logicalHeight); // Use logical dimensions
        }
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const processAudio = async () => {
      setIsLoading(true);
      setNormalizedData([]);
      let audioContext: AudioContext | null = null;

      try {
        audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        const response = await fetch(audioSrc);
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

        const channelData = audioBuffer.getChannelData(0);
        const samples = Math.floor(width); 
        const blockSize = Math.floor(channelData.length / samples);
        const data: number[] = [];

        if (blockSize > 0) {
          for (let i = 0; i < samples; i++) {
            let sum = 0;
            for (let j = 0; j < blockSize; j++) {
              sum += Math.abs(channelData[i * blockSize + j]);
            }
            data.push(sum / blockSize);
          }
        } else {
          for (let i = 0; i < samples; i++) {
            const index = Math.floor((i / samples) * channelData.length);
            data.push(Math.abs(channelData[index] || 0));
          }
        }
        
        const maxVal = Math.max(...data);
        if (maxVal > 0) {
          setNormalizedData(data.map(val => val / maxVal));
        } else {
          setNormalizedData(new Array(samples).fill(0));
        }
      } catch (error) {
        console.error('Error processing audio:', error);
        setNormalizedData([]);
      } finally {
        setIsLoading(false);
        if (audioContext && audioContext.state !== 'closed') {
          audioContext.close().catch(e => console.error('Error closing AudioContext:', e));
        }
      }
    };

    processAudio();

  }, [audioSrc, width, height]);

  useEffect(() => {
    if (!canvasRef.current) return;
    
    const canvas = canvasRef.current; // DPR handled in previous useEffect for setting canvas.width/height
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // ctx.scale(dpr, dpr) was already called when canvas dimensions were set.
    // Drawing operations should use logical width/height.

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);

    if (isLoading) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.textAlign = 'center';
      ctx.font = '16px Arial';
      ctx.fillText('Loading waveform...', width / 2, height / 2);
      return;
    }

    if (normalizedData.length === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.textAlign = 'center';
      ctx.font = '14px Arial';
      ctx.fillText('No waveform data', width / 2, height / 2);
      return;
    }
    
    ctx.fillStyle = waveColor;
    const sampleWidth = width / normalizedData.length;
    const centerY = height / 2;

    ctx.beginPath();
    ctx.moveTo(0, centerY);

    normalizedData.forEach((value, i) => {
      const amplitude = value * (height / 2) * 0.95;
      const x = i * sampleWidth;
      ctx.lineTo(x, centerY - amplitude);
    });

    ctx.lineTo(width, centerY); 

    for (let i = normalizedData.length - 1; i >= 0; i--) {
      const value = normalizedData[i];
      const amplitude = value * (height / 2) * 0.95;
      const x = i * sampleWidth;
      ctx.lineTo(x, centerY + amplitude);
    }
    
    ctx.closePath();
    ctx.fill();

    // Draw playhead if duration is available
    if (duration > 0 && currentTime >= 0) {
      const playheadX = (currentTime / duration) * width;
      ctx.strokeStyle = 'rgba(255, 0, 0, 0.7)'; // Red, slightly transparent
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();
    }

  }, [normalizedData, isLoading, width, height, waveColor, backgroundColor, currentTime, duration]);

  const handleCanvasClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek || !canvasRef.current || duration === 0 || width === 0) return;

    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    
    // Ensure width is not zero to prevent division by zero
    const clickedTime = (x / width) * duration;
    onSeek(Math.max(0, Math.min(clickedTime, duration))); // Clamp between 0 and duration
  };

  return (
    <div 
      className="w-full relative cursor-pointer" // Added cursor-pointer for better UX
      style={{ width: `${width}px`, height: `${height}px` }}
      onClick={handleCanvasClick}
    >
      <canvas ref={canvasRef} />
    </div>
  );

};
