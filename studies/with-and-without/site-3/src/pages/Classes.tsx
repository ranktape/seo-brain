import { Link } from 'react-router-dom';
import Head from '../components/Head';

export default function Classes() {
  return (
    <>
      <Head title="Classes" description="One evening for £48, or six weeks for £240. Clay, glaze and two firings are in the price." path="/classes" />
      <h1>Classes</h1>
      <h2>One evening, £48</h2>
      <p>Three hours at the wheel. You make two pieces, we glaze and fire them, and you fetch them three weeks later.</p>
      <h2>Six weeks, £240</h2>
      <p>The same evening every week, with the same six people. You leave with a shelf of your own.</p>
      <img src="/pictures/hands.jpg" alt="Two hands closing the neck of a vase" width="1200" height="800" />
      <p>
        Something to ask first? <Link to="/questions">It may be answered here</Link>.
      </p>
    </>
  );
}
