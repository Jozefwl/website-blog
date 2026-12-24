import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router';
import { describe, expect, test, vi } from 'vitest';

// No network in page tests.
vi.mock('../hooks/useServiceStatus.js', () => ({ useServiceStatus: () => ({ summary: null, error: null }) }));
vi.mock('../hooks/useMetrics.js', () => ({ useMetrics: () => ({ nodes: [], error: null }) }));
// Reduced motion: transitions resolve instantly, so history logic is testable without animation frames.
vi.mock('motion/react', async (importOriginal) => ({ ...(await importOriginal()), useReducedMotion: () => true }));

const { default: App } = await import('../App.jsx');
const { ServicesView } = await import('./Services.jsx');
const { default: Projects } = await import('./Projects.jsx');
const { default: Contact } = await import('./Contact.jsx');
const { ABOUT_SUBTITLE } = await import('../data/about.js');
const { LIVE_SERVICES } = await import('../data/services.js');

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('routes', () => {
  test.each([
    ['/about', 'About Jozef Waldhauser'],
    ['/projects', 'Projects'],
    ['/services', 'Links/Services'],
    ['/contact', 'Contact Me'],
    ['/links', 'Links/Services'],
    ['/nope', 'Unit not found'],
  ])('%s shows "%s"', (path, heading) => {
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  test('home is the rack without navbar', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: /Open About/ })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });
});

describe('Navigation history', () => {
  function BackButton() {
    const navigate = useNavigate();
    return (
      <button type="button" onClick={() => navigate(-1)}>
        test-back
      </button>
    );
  }

  test('hop: rack auto-opens next and replaces history', async () => {
    render(
      <MemoryRouter initialEntries={['/projects']}>
        <App />
        <BackButton />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Contact' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Contact Me' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'test-back' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Projects' })).toBeInTheDocument();
  });
});

describe('Services', () => {
  const renderServices = (summary = null) =>
    render(
      <MemoryRouter>
        <ServicesView summary={summary} />
      </MemoryRouter>,
    );

  // Pipeline graphs: one list item per stage; each holds the stage name and its job (name + note).
  function pipeline(title) {
    const show = screen.queryByRole('button', { name: 'Show diagrams' });
    if (show) fireEvent.click(show);
    const section = screen.getByRole('heading', { name: title }).closest('section');
    return within(section)
      .getAllByRole('listitem')
      .map((li) => ({
        stage: li.querySelector('[data-stage]').textContent,
        job: li.querySelector('[data-job]').textContent,
        passed: !!li.querySelector('[data-status="passed"]'),
      }));
  }

  test('services: both diagrams and their titles are hidden behind one button', () => {
    renderServices();
    const button = screen.getByRole('button', { name: 'Show diagrams' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'How a release ships' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'What a visitor hits' })).toBeNull();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveTextContent('Hide diagrams');
    expect(screen.getByRole('heading', { name: 'How a release ships' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What a visitor hits' })).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByRole('heading', { name: 'How a release ships' })).toBeNull();
  });

  test('services: the whole service row is one link (name, note and badges)', () => {
    renderServices();
    const link = screen.getByRole('link', { name: 'ERPNext' });
    expect(link).toHaveAttribute('href', 'https://erp.waldhauser.sk');
    expect(link).toHaveTextContent('landing page');
    expect(link.querySelectorAll('img')).toHaveLength(2);
    expect(link.parentElement.tagName).toBe('LI');
  });

  test('services: the release pipeline, stage by stage', () => {
    renderServices();
    const stages = pipeline('How a release ships');
    expect(stages.map((s) => s.stage)).toEqual(['Trigger', 'Build', 'Registry', 'GitOps', 'Deploy']);
    expect(stages.map((s) => s.job)).toEqual(['Run workflow', 'GitHub Actions runner', 'Harbor', 'git commit', 'ArgoCD']);
    expect(stages.every((s) => s.passed)).toBe(true);
  });

  test('services: the visitor path, stage by stage, with the 3-node cluster', () => {
    renderServices();
    const stages = pipeline('What a visitor hits');
    expect(stages.map((s) => s.stage)).toEqual(['Edge', 'Ingress', 'Cluster']);
    expect(stages.map((s) => s.job)).toEqual(['Cloudflare', 'Traefik', 'k3s · 3 nodes']);
  });

  test('services: every live link present', () => {
    renderServices();
    for (const { href } of LIVE_SERVICES) {
      const link = document.querySelector(`a[href="${href}"]`);
      expect(link).not.toBeNull();
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  test('services: monitored rows show live Uptime Kuma badges (status + 24 h uptime)', () => {
    renderServices();
    const row = (name) => screen.getByRole('link', { name }).closest('li');
    const srcs = (name) => [...row(name).querySelectorAll('img')].map((img) => new URL(img.src).pathname);
    expect(srcs('ERPNext')).toEqual(['/api/badge/10/status', '/api/badge/10/uptime/24']);
    expect(srcs('rrautodoprava.sk')).toEqual(['/api/badge/19/status', '/api/badge/19/uptime/24']);
    expect(srcs('Status page')).toEqual([]); // no monitor, no badge
    expect(within(row('ERPNext')).getByRole('img', { name: 'ERPNext status' })).toBeInTheDocument();
    expect(within(row('ERPNext')).getByRole('img', { name: 'ERPNext uptime (24 h)' })).toBeInTheDocument();
  });

  test('services: links only to the public allow-list, no IP addresses', () => {
    const { container } = renderServices();
    const allowed = new Set([...LIVE_SERVICES.map((s) => new URL(s.href).host), 'github.com', 'www.linkedin.com', 'www.youtube.com']);
    for (const a of container.querySelectorAll('a[href^="http"]')) {
      expect(allowed).toContain(new URL(a.href).host);
    }
    expect(container.textContent).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b/);
  });
});

describe('Projects', () => {
  const renderProjects = () =>
    render(
      <MemoryRouter>
        <Projects />
      </MemoryRouter>,
    );

  test('projects: day job first, then the four curated cards', () => {
    renderProjects();
    const dayJob = screen.getByRole('heading', { name: 'Day job' });
    const cards = screen.getAllByRole('article');
    expect(dayJob.compareDocumentPosition(cards[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Swissgrid · eSett · TenneT')).toBeInTheDocument();
    expect(cards).toHaveLength(4);
    expect(cards.map((c) => c.querySelector('h3').textContent)).toEqual(['waldhauser.sk', 'erp.waldhauser.sk', 'biot-shutter', 'rrautodoprava.sk']);
  });

  test('projects: dropped repos are gone', () => {
    renderProjects();
    expect(
      screen.queryByText(/beer-sniper|applications-waldoserver|ansible-deployment-strategies|computation-module|deployment-react-api/),
    ).toBeNull();
  });

  test('projects: every card has the same five rows, so they line up in the grid', () => {
    renderProjects();
    for (const card of screen.getAllByRole('article')) {
      expect(card.children).toHaveLength(5); // header, description, hard part, stack, links
    }
    // rrautodoprava.sk has no hard part: its row is an empty, hidden placeholder.
    const rene = screen.getAllByRole('article')[3];
    expect(rene.children[2]).toBeEmptyDOMElement();
    expect(rene.children[2]).toHaveAttribute('aria-hidden', 'true');
  });

  test('projects: rrautodoprava.sk lists GitHub first, the live site below it', () => {
    renderProjects();
    const rene = screen.getAllByRole('article')[3];
    expect([...rene.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['View on GitHub →', 'Open the site →']);
  });

  test('projects: the ERPNext card is about the bachelor thesis and links to both', () => {
    renderProjects();
    const erp = screen.getAllByRole('article')[1];
    expect(erp).toHaveTextContent(/bachelor's thesis/i);
    expect(erp.querySelector('a[href="https://erp.waldhauser.sk"]')).not.toBeNull();
    expect(erp.querySelector('a[href="https://theses.cz/id/kcpm3j/?lang=en"]')).not.toBeNull();
  });

  test('projects: links', () => {
    renderProjects();
    for (const href of ['https://rrautodoprava.sk', 'https://github.com/Jozefwl/rene-website', 'https://github.com/Jozefwl/biot-shutter']) {
      const link = document.querySelector(`a[href="${href}"]`);
      expect(link).not.toBeNull();
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    expect(screen.getByRole('link', { name: 'More on GitHub' })).toHaveAttribute('href', 'https://github.com/Jozefwl');
  });
});

describe('About', () => {
  const renderAbout = () => renderAt('/about');

  test('about: subtitle and three story sections', () => {
    renderAbout();
    expect(screen.getByText(ABOUT_SUBTITLE.en)).toBeInTheDocument();
    for (const name of ['How it started', 'Where it went', 'In my free time', "Let's connect"]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
  });

  test('about: thesis and thingiverse links', () => {
    renderAbout();
    expect(screen.getByRole('link', { name: 'Read it on theses.cz' })).toHaveAttribute('href', 'https://theses.cz/id/kcpm3j/?lang=en');
    expect(screen.getByRole('link', { name: "It's on Thingiverse" })).toHaveAttribute('href', 'https://www.thingiverse.com/thing:7402283');
  });

  test('about: prose, not bullet lists', () => {
    renderAbout();
    expect(within(screen.getByRole('main')).queryAllByRole('listitem')).toHaveLength(0);
  });

  test('about: facts survive', () => {
    renderAbout();
    for (const fact of [/about 4 W/, /Panasonic Toughbook CF-19/, /Swissgrid, eSett and TenneT/, /edge of your city/]) {
      expect(screen.getByText(fact)).toBeInTheDocument();
    }
  });
});

describe('Contact', () => {
  test('submit builds the mailto link', async () => {
    const onSend = vi.fn();
    render(
      <MemoryRouter>
        <Contact onSend={onSend} />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByLabelText('Name:'), 'Jo');
    await userEvent.type(screen.getByLabelText('Message:'), 'Hi');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSend).toHaveBeenCalledWith(expect.stringContaining('Name:%20Jo%0A%0AMessage:%0AHi'));
  });

  test('the email is a mailto link and can be copied', async () => {
    const user = userEvent.setup(); // gives jsdom a clipboard
    render(
      <MemoryRouter>
        <Contact />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'jozef@waldhauser.sk' })).toHaveAttribute('href', 'mailto:jozef@waldhauser.sk');
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('jozef@waldhauser.sk');
  });

  test('empty form does not send', async () => {
    const onSend = vi.fn();
    render(
      <MemoryRouter>
        <Contact onSend={onSend} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onSend).not.toHaveBeenCalled();
  });
});
