import { Points } from '@/features/settings/parts';

/** Shown to people under 18 when they start and again before their first letter. */
export const SafetyPoints = () => (
  <Points
    items={[
      { icon: 'people', text: 'Only connect with people you know in real life.' },
      { icon: 'lock', text: 'Keep your address, school, passwords and codes to yourself.' },
      { icon: 'block', text: 'You can block or report anyone. They won’t be told.' },
      { icon: 'heart', text: 'If something feels wrong, talk to an adult you trust. It’s never your fault.' },
    ]}
  />
);
