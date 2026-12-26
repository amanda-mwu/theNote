import { useRouter } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon, StampArt } from '@/art';
import { matchRanges, searchTerms, type LocalLetter, type SearchHit } from '@/data';
import { EnvelopeCard, Tap, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';

import { ANSWER_ENVELOPE, isAnswerSealed, isSealed, letterCaption, letterDate } from './format';
import { excerpt, Marked } from './Marked';

export interface LetterCardProps {
  hit: SearchHit;
  name: string;
  /** Marks the words in the name; matches in the text come with `hit`. */
  query?: string;
  /** Always as an envelope, without any of the text. */
  envelope?: boolean;
  /** Just before its page opens. */
  onOpen?: () => void;
}

/** An answer that was not looked at yet: a sealed envelope with the question it belongs to on it. Of the answer itself it shows nothing. */
export function AnswerCard({ letter, name, onOpen }: { letter: LocalLetter; name: string; onOpen?: () => void }) {
  const router = useRouter();
  if (!letter.answer) return null;
  const open = () => {
    onOpen?.();
    router.push(routes.letter(letter.id));
  };
  return (
    <EnvelopeCard
      {...ANSWER_ENVELOPE} name={name} caption="An answer from" icon="write" date={letterDate(letter.answer.answered_at)} stationery={letter.answer.stationery}
      opened={false} status="Sealed" about={{ label: 'You asked', text: excerpt(letter.body, []).text }} favorite={letter.favorite} onPress={open}
    />
  );
}

/**
 * One letter in a list. A sealed one is an envelope and says nothing about its text; the others show
 * the beginning on their own paper. A sent letter never shows anything about the other person.
 */
export const LetterCard = memo(function LetterCard({ hit, name, query = '', envelope = false, onOpen }: LetterCardProps) {
  const router = useRouter();
  const theme = useTheme();
  const { letter } = hit;
  const open = () => {
    onOpen?.();
    router.push(routes.letter(letter.id));
  };
  const caption = letterCaption(letter);
  const date = letterDate(letter.sent_at);
  const sealed = isSealed(letter);
  const icon = letter.kind === 'question' ? 'questions' : 'note';

  if (sealed || envelope) {
    const status = sealed
      ? (letter.later ? ({ status: 'Kept for later', statusIcon: 'clock' } as const) : ({ status: 'Sealed' } as const))
      : ownStatus(hit);
    return (
      <EnvelopeCard
        name={name} caption={caption} icon={icon} date={date} stationery={letter.stationery} envelope={letter.envelope} stamp={letter.stamp}
        seal={letter.seal} opened={!sealed} favorite={letter.favorite} {...status} onPress={open}
      />
    );
  }

  const paper = theme.stationery(letter.stationery);
  const question = letter.kind === 'question';
  const { status, statusIcon } = ownStatus(hit);
  const body = excerpt(letter.body, hit.ranges.body);
  const sealedAnswer = isAnswerSealed(letter);
  const answer = !sealedAnswer && letter.answer && excerpt(letter.answer.body, hit.ranges.answer, 140);
  return (
    <Tap
      onPress={open}
      accessibilityLabel={[`${caption} ${name}`, date, body.text, sealedAnswer ? 'An answer is here' : null, status, letter.favorite ? 'Favorite' : null].filter(Boolean).join(', ')}
      style={[styles.card, { backgroundColor: paper.paper, borderColor: paper.paperEdge, borderRadius: theme.radii.paper, boxShadow: theme.shadows.paper }]}
      pressedStyle={styles.pressed}
    >
      <View style={styles.head}>
        <Icon name={icon} size={22} color={paper.accent} />
        <View style={styles.names}>
          <Text variant="caption" color={paper.inkMuted}>{caption}</Text>
          <Marked variant="handSmall" color={paper.ink} text={name} ranges={matchRanges(name, searchTerms(query))} markColor={paper.accent} />
        </View>
        {theme.largeText ? null : <StampArt id={letter.stamp} size={34} />}
      </View>
      <Marked variant={question ? 'subheading' : 'body'} color={paper.ink} numberOfLines={3} {...body} markColor={paper.accent} />
      {answer ? (
        <View style={[styles.answer, { borderLeftColor: paper.accent }]}>
          <Text variant="caption" color={paper.inkMuted}>{letter.mine ? 'Their answer' : 'Your answer'}</Text>
          <Marked color={paper.ink} numberOfLines={2} {...answer} markColor={paper.accent} />
        </View>
      ) : null}
      {sealedAnswer ? (
        <View style={styles.status}>
          <Icon name="envelope" size={18} color={paper.accent} />
          <Text variant="label" color={paper.accent}>An answer is here</Text>
        </View>
      ) : null}
      <View style={styles.foot}>
        <Text variant="caption" color={paper.inkMuted}>{date}</Text>
        {letter.favorite ? <Icon name="heartFilled" size={16} color={paper.accent} /> : null}
        {status ? (
          <View style={styles.status}>
            {statusIcon ? <Icon name={statusIcon} size={16} color={paper.ink} /> : null}
            <Text variant="overline" color={paper.ink}>{status}</Text>
          </View>
        ) : null}
      </View>
    </Tap>
  );
});

/** Only what the reader did with it themselves. */
function ownStatus({ letter }: SearchHit) {
  if (letter.answerStatus === 'attention') return { status: 'Your answer needs a look', statusIcon: 'warning' } as const;
  if (letter.answerStatus) return { status: 'Your answer isn’t sent yet', statusIcon: 'offline' } as const;
  if (letter.archived) return { status: 'Put away', statusIcon: 'archive' } as const;
  if (letter.later) return { status: 'Kept for later', statusIcon: 'clock' } as const;
  return {};
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 10 },
  pressed: { transform: [{ scale: 0.985 }] },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  names: { flex: 1, minWidth: 0 },
  answer: { borderLeftWidth: 3, paddingLeft: 12, gap: 2 },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 4 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
});
