import { z } from 'zod';

export const pitchRequestSchema = z.object({
  kind: z.enum(['reference', 'microphone']),
  id: z.number().int().nonnegative(),
  samples: z.instanceof(Float32Array),
  sampleRate: z.number().finite().positive(),
});

export const pitchResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('reference'),
    id: z.number().int(),
    track: z.object({
      pitches: z.array(z.number().finite().positive().nullable()),
      intervalSec: z.number().finite().positive(),
      singableTime: z.number().finite().nonnegative(),
      octaveAnchorSemitone: z.number().finite().nullable(),
    }),
  }),
  z.object({
    kind: z.literal('microphone'),
    id: z.number().int(),
    pitch: z.number().finite().positive().nullable(),
  }),
  z.object({ kind: z.literal('error'), id: z.number().int() }),
]);
