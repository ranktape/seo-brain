import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer>
      <p>Potter's Lane, 9 Quayside Lane, Leith. Tuesday to Saturday, 10:00 to 18:00.</p>
      <p>
        <Link to="/classes">Book a class</Link> · <Link to="/questions">Questions</Link>
      </p>
    </footer>
  );
}
