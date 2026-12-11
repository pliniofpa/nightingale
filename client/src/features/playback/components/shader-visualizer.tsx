import { Canvas } from '@react-three/fiber';

import type { MicReactiveRef } from '@/features/microphone/hooks/use-mic-reactive';
import { useReactiveShaderUniforms } from '@/features/playback/hooks/use-reactive-shader-uniforms';
import { usePlaybackMedia } from '@/features/playback/providers/playback-media-context';

import { ShaderFrameLoop } from './shader-frame-loop';
import { shaders, vertexShader } from './shaders';

type ShaderVisualizerProps = {
  shaderIndex: number;
  isPlaying: boolean;
  customFragment?: string;
  reactiveRef?: MicReactiveRef;
  className?: string;
  onReady?: () => void;
};

const ShaderQuad = ({
  shaderIndex,
  isPlaying,
  customFragment,
  reactiveRef,
}: ShaderVisualizerProps) => {
  const fragmentShader = customFragment ?? shaders[shaderIndex].fragmentShader;
  const uniforms = useReactiveShaderUniforms(reactiveRef, isPlaying);

  return (
    <mesh>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        key={typeof customFragment === 'string' && customFragment !== '' ? 'custom' : shaderIndex}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
      />
    </mesh>
  );
};

export const ShaderVisualizer = ({
  className = 'fixed inset-0',
  onReady,
  ...props
}: ShaderVisualizerProps) => {
  const media = usePlaybackMedia();
  return (
    <div className={className}>
      <Canvas
        flat
        dpr={media?.shaderPixelRatio ?? 1}
        frameloop="never"
        gl={{ antialias: false }}
        onCreated={() => requestAnimationFrame(() => onReady?.())}
      >
        <ShaderQuad {...props} />
        <ShaderFrameLoop
          key={props.customFragment ?? props.shaderIndex}
          playing={props.isPlaying}
          frameRate={media?.shaderFrameRate ?? 60}
        />
      </Canvas>
    </div>
  );
};
