import styles from './page.module.css';

/**
 * The planned modes of Kvadrat, in milestone order.
 *
 * Kept as data so the page renders one list with stable keys, and so the
 * wording can be checked against docs/MILESTONES.md in one place.
 */
const PLANNED = [
  {
    name: 'Arrange',
    text: 'An 8-track timeline with sections, a chord lane, and reusable clips.',
  },
  {
    name: 'Loop',
    text: 'A loop machine: clips and scenes launched in time, sharing the same project.',
  },
  {
    name: 'Edit',
    text: 'A piano roll for chip tracks and a rhythm-machine step sequencer for drums.',
  },
  {
    name: 'Compose with AI',
    text: 'A validated JSON format an AI agent can write, check, and fix on its own.',
  },
] as const;

/**
 * The M0 landing page.
 *
 * It proves the static export and states the status honestly: the
 * foundation exists, the sequencer does not yet. No interactive surface
 * belongs here until the milestone that builds it.
 *
 * @returns The landing page.
 */
const HomePage = () => (
  <main className={styles['page']}>
    <div className={styles['square']} aria-hidden="true" />
    <p className={styles['kicker']}>8 tracks / square wave / static page</p>
    <h1 className={styles['title']}>Kvadrat</h1>
    <p className={styles['lede']}>
      A planned 8-track hybrid DAW for 8-bit chiptune pop in the browser: arrangement timeline,
      reusable clips, a loop-machine performance view, and a rhythm-machine drum track, designed
      so that an AI agent can compose for it through a validated JSON format.
    </p>
    <p className={styles['status']}>
      Status: foundation only. The monorepo, rules, and CI exist; the sequencer, sound engine,
      and project formats are planned work, not features you can use yet.
    </p>
    <h2 className={styles['heading']}>Planned</h2>
    <ul className={styles['list']}>
      {PLANNED.map((item) => (
        <li key={item.name} className={styles['item']}>
          <span className={styles['itemName']}>{item.name}</span>
          <span>{item.text}</span>
        </li>
      ))}
    </ul>
    <p className={styles['footer']}>
      Named for the square at the core of the sound. Code MIT licensed; drum recordings CC0.{' '}
      <a href="https://github.com/konsterna/kvadrat">Source and milestones on GitHub</a>
    </p>
  </main>
);

export default HomePage;
