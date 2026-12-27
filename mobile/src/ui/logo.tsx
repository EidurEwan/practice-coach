import React from 'react';
import { View } from 'react-native';
import Svg from 'react-native-svg';
import { HUES, type } from '../theme/tokens';
import { useDrawId } from './bridge';
import { Art } from './drops';
import { Drop } from './metaball';
import { Row, Txt } from './primitives';

/**
 * Three drops, each bigger than the last, as the time grows before a topic is
 * back. The images in `assets` are this same drawing (see `assets/logo.svg`),
 * the large ones with an outline.
 */
const DROPS: Drop[] = [
  { key: 'large', color: HUES[0], x: 0, y: 0, r: 42, stretch: 0 },
  { key: 'middle', color: HUES[1], x: -54, y: 54, r: 28, stretch: 0, cling: 45 },
  { key: 'small', color: HUES[2], x: -100, y: 27, r: 19, stretch: 0, cling: 45 },
];
const BOX = { x: -120, y: -43, width: 163, height: 126 };

/**
 * The mark on its own. The name stands beside it, so it says nothing itself.
 * It has no outline: this small, that is one pale pixel, which only blurs it.
 */
export function Mark({ height }: { height: number }) {
  const id = useDrawId();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={(height * BOX.width) / BOX.height} height={height} viewBox={`${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`}>
        <Art drops={DROPS} id={id} width={4 * BOX.width} line={0} />
      </Svg>
    </View>
  );
}

/** The mark with the name beside it. */
export function Logo({ height }: { height: number }) {
  return (
    <Row gap={10}>
      <Mark height={height} />
      <Txt style={type.wordmark}>Interval</Txt>
    </Row>
  );
}
