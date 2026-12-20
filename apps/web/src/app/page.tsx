import { Studio } from './studio';

/**
 * The page is the instrument: the arrange screen, opening on the
 * autosave where one stands and the example song otherwise. Piano
 * roll, preset editing, and the loop machine do not exist yet, and
 * the screen's footer says so rather than letting a timeline imply
 * a finished sequencer.
 *
 * @returns The arrange screen.
 */
const HomePage = () => <Studio />;

export default HomePage;
