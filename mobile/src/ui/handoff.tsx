import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { useTheme } from '../theme/theme';
import { Field, PrimaryButton, Txt } from './primitives';
import { shareText } from './share';

/**
 * A message out to Claude and its answer back in, carried by hand. This is the
 * only part that knows it is done by copying: the messages and how the answers are
 * read are in `engine/claude.ts`. `problem` says what is wrong with what was pasted.
 * Without one the answer has been read, and the message has done its work.
 */
export function Handoff({ message, reply, onReply, problem }: { message: string; reply?: string; onReply?: (text: string) => void; problem?: string | null }) {
  const t = useTheme();
  const [copied, setCopied] = useState<string | null>(null);
  const ready = copied === message;
  return (
    <View style={{ gap: 14 }}>
      {reply?.trim() && !problem ? null : <PrimaryButton
        tone="surface"
        label={ready ? 'Copied. Open Claude' : 'Copy the message'}
        onPress={async () => {
          if (ready) return void Linking.openURL('https://claude.ai/new').catch(() => undefined);
          if (await shareText(message)) setCopied(message);
        }}
      />}
      {onReply ? (
        <View>
          <Field label="Claude's last answer" value={reply ?? ''} onChangeText={onReply} placeholder="Paste it here" multiline />
          {reply?.trim() && problem ? (
            <Txt v="small" c={t.c.mut} style={{ marginTop: 8 }}>
              {problem}
            </Txt>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
