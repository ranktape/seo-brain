import { Link } from 'react-router-dom';
import Head from '../components/Head';

export default function Journal() {
  return (
    <>
      <Head title="Journal" description="Notes from the studio: what goes wrong, and why that is often the good part." path="/journal" />
      <h1>Journal</h1>
      <h2>
        <Link to="/journal/why-glazes-run">Why glazes run</Link>
      </h2>
      <p>Too thick, too hot, or on purpose.</p>
      <h2>
        <Link to="/journal/your-first-bowl">Your first bowl</Link>
      </h2>
      <p>It will lean. Keep it.</p>
    </>
  );
}
