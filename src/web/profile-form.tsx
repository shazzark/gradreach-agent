'use client';

import type { ComponentProps } from 'react';

// Preserve unsaved entries when related fields disagree. The server validates independently.
export function ProfileForm(props: ComponentProps<'form'>) {
  return <form {...props} onInput={event => {
    const form = event.currentTarget;
    const scale = form.elements.namedItem('gpaScale');
    const gpa = form.elements.namedItem('gpa');
    const tuition = form.elements.namedItem('maxAnnualTuition');
    const currency = form.elements.namedItem('tuitionCurrency');
    if (scale instanceof HTMLInputElement && gpa instanceof HTMLInputElement) {
      scale.setCustomValidity(gpa.valueAsNumber > scale.valueAsNumber ? 'The GPA scale must be at least as high as your CGPA.' : '');
    }
    if (tuition instanceof HTMLInputElement && currency instanceof HTMLInputElement) {
      currency.required = tuition.value !== '';
    }
  }}/>;
}
