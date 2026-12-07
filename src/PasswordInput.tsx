import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Input } from './ui';

export default function PasswordInput(props: Omit<ComponentProps<typeof Input>, 'type'>) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const label = (visible ? 'Hide ' : 'Show ') + props.label.toLowerCase();
  const Icon = visible ? EyeOff : Eye;

  return <div className="password-input">
    <Input {...props} id={id} type={visible ? 'text' : 'password'} />
    <button type="button" aria-label={label} title={label} aria-controls={id} onClick={() => setVisible(value => !value)}>
      <Icon size={20} aria-hidden="true" />
    </button>
  </div>;
}
