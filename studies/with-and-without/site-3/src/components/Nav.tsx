import { Link } from 'react-router-dom';

const MENU = [
  { to: '/classes', label: 'Classes' },
  { to: '/journal', label: 'Journal' },
  { to: '/about', label: 'About' },
  { to: '/questions', label: 'Questions' },
  { to: '/contact', label: 'Contact' },
];

export default function Nav() {
  return (
    <header>
      <Link to="/" className="name">
        Potter's Lane
      </Link>
      <nav>
        {MENU.map((m) => (
          <Link key={m.to} to={m.to}>
            {m.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
