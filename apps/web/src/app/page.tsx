import { EditingShell } from './editing-shell';
import { Studio } from './studio';

/**
 * The page is the instrument: the four modes, opening on the
 * autosave where one stands and the first run's demo song
 * otherwise (ADR 0025) - Sounds, Clips, Sections, and Song.
 *
 * @returns The arrange screen.
 */
const HomePage = () => (
  <EditingShell>
    <Studio />
  </EditingShell>
);

export default HomePage;
