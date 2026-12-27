import React, { useId } from 'react';
import { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { blendEnds, joint, jointEnds, jointPath, Stretched } from './metaball';

/** The bridge between two drops, running from one colour into the other. */
export function Bridge({ a, b, from, to, id, reach, cling }: { a: Stretched; b: Stretched; from: string; to: string; id: string; reach?: number; cling?: number }) {
  const j = joint(a, b, reach, cling);
  if (!j) return null;
  if (from === to) return <Path d={jointPath(j)} fill={from} />;
  const apart = Math.hypot(b.x - a.x, b.y - a.y) > a.r + b.r;
  return (
    <>
      <Defs>
        <LinearGradient id={id} gradientUnits="userSpaceOnUse" {...(apart ? blendEnds(a, b) : jointEnds(j))}>
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Path d={jointPath(j)} fill={`url(#${id})`} />
    </>
  );
}

/** An id that is safe inside url(#…). */
export function useDrawId(): string {
  return `d${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}
