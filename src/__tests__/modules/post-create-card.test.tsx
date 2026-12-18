import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '../helpers/test-utils';
import PostCreateCard from '../../components/post-create-card';

const props = () => ({
  open: true,
  title: 'Student Created',
  subtitle: 'Ali Hassan',
  createButtonLabel: 'New Student',
  onCreateNew: vi.fn(),
  onClose: vi.fn(),
});

describe('PostCreateCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders title, subtitle and the primary action label', () => {
    render(<PostCreateCard {...props()} />);
    expect(screen.getByRole('dialog', { name: 'Student Created' })).toBeInTheDocument();
    expect(screen.getByText('Ali Hassan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Student' })).toBeInTheDocument();
  });

  it('triggers onCreateNew on Enter', () => {
    const p = props();
    render(<PostCreateCard {...p} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'New Student' }), { key: 'Enter' });
    expect(p.onCreateNew).toHaveBeenCalledTimes(1);
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it('triggers onCreateNew on primary button click', () => {
    const p = props();
    render(<PostCreateCard {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'New Student' }));
    expect(p.onCreateNew).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape', () => {
    const p = props();
    render(<PostCreateCard {...p} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.onCreateNew).not.toHaveBeenCalled();
  });

  it('closes on backdrop click but not on card click', () => {
    const p = props();
    render(<PostCreateCard {...p} />);
    const overlay = screen.getByRole('dialog').parentElement!;
    fireEvent.click(screen.getByRole('dialog'));
    expect(p.onClose).not.toHaveBeenCalled();
    fireEvent.click(overlay);
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Cross button click', () => {
    const p = props();
    render(<PostCreateCard {...p} />);
    fireEvent.click(document.querySelector('[aria-label="Close"]') as HTMLElement);
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.onCreateNew).not.toHaveBeenCalled();
  });

  it('closes (not create) when Enter is pressed on the Cross button', () => {
    const p = props();
    render(<PostCreateCard {...p} />);
    fireEvent.keyDown(document.querySelector('[aria-label="Close"]') as HTMLElement, { key: 'Enter' });
    expect(p.onClose).toHaveBeenCalledTimes(1);
    expect(p.onCreateNew).not.toHaveBeenCalled();
  });

  it('renders nothing when closed', () => {
    const p = { ...props(), open: false };
    render(<PostCreateCard {...p} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
