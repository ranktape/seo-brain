import { Link } from 'react-router-dom';
import Head from '../components/Head';

export default function YourFirstBowl() {
  return (
    <>
      <Head title="Your first bowl" description="What happens in the first hour at the wheel, and why the bowl leans." path="/journal/your-first-bowl" />
      <h1>Your first bowl</h1>
      <p>The first twenty minutes go into getting the clay to stand in the middle. Nobody believes it takes that long.</p>
      <p>
        Then it opens under your thumbs, all at once. <Link to="/classes">Come and try</Link>.
      </p>
    </>
  );
}
