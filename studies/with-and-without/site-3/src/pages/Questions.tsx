import { Link } from 'react-router-dom';
import Head from '../components/Head';

export default function Questions() {
  return (
    <>
      <Head title="Questions" description="What to wear, whether children can come, and what happens when a pot cracks." path="/questions" />
      <h1>Questions</h1>
      <h2>What should I wear?</h2>
      <p>Something that has met paint before. We have aprons, and clay washes out.</p>
      <h2>Can children come?</h2>
      <p>From nine years old, with a grown-up at the next wheel.</p>
      <h2>What if my pot cracks in the kiln?</h2>
      <p>About one in thirty does. You come back for another evening and pay nothing.</p>
      <p>
        Anything else? <Link to="/contact">Write to us</Link>.
      </p>
    </>
  );
}
