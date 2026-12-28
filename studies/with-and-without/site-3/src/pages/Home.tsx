import { Link } from 'react-router-dom';
import Head from '../components/Head';

const SHELF = [
  ['tall-vase.jpg', 'A tall grey vase'],
  ['breakfast-bowls.jpg', 'Four breakfast bowls in a stack'],
  ['blue-jug.jpg', 'A blue jug with a wide handle'],
  ['egg-cups.jpg', 'Six egg cups, none alike'],
  ['serving-plate.jpg', 'A serving plate with a run of green glaze'],
  ['tea-mugs.jpg', 'Two tea mugs beside the kiln'],
] as const;

export default function Home() {
  return (
    <>
      <Head title="Pottery classes in Leith" description="Learn to throw a bowl in one evening. Eight wheels, small groups, clay and firing included." path="/" />
      <img className="hero" src="/pictures/studio.jpg" alt="Eight people at their wheels in the studio" width="1600" height="900" />
      <h1>Make something you will use every morning</h1>
      <p>
        Eight wheels, one long table and a kettle that never rests. <Link to="/classes">See the classes</Link>.
      </p>
      <h2>Made here last month</h2>
      <div className="shelf">
        {SHELF.map(([file, alt]) => (
          <img key={file} src={`/pictures/${file}`} alt={alt} width="600" height="600" />
        ))}
      </div>
    </>
  );
}
