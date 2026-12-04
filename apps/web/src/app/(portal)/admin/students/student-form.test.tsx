import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import type { ClassOptions } from '@/lib/class-options';
import { EMPTY_STUDENT, StudentForm, type StudentFormValues } from './student-form';

const JSS2 = '7d8d2c7e-0d55-4a0c-9a77-0c1a7f1b2a01';
const SS1 = '7d8d2c7e-0d55-4a0c-9a77-0c1a7f1b2a02';
const SCIENCE = '7d8d2c7e-0d55-4a0c-9a77-0c1a7f1b2a03';

const options: ClassOptions = {
  classes: [
    { id: JSS2, name: 'JSS2 A', level: 'JSS', sortOrder: 8, isActive: true },
    { id: SS1, name: 'SS1', level: 'SSS', sortOrder: 10, isActive: true },
  ],
  departments: [{ id: SCIENCE, name: 'Science' }],
};

const filled: StudentFormValues = {
  ...EMPTY_STUDENT,
  firstName: 'Aisha',
  lastName: 'Bello',
  dateOfBirth: '2013-03-14',
  studentNumber: 'stu-142',
  admissionNumber: 'asa/2026/142',
  parentPhone: '+2348031234567',
  homeAddress: '12 Igbesa Road, Agbara',
  stateOfOrigin: 'Ogun',
  classId: JSS2,
};

function setup(defaultValues: StudentFormValues, onSubmit = vi.fn(() => Promise.resolve())) {
  render(
    <StudentForm
      mode="create"
      options={options}
      defaultValues={defaultValues}
      submitLabel="Add student"
      onSubmit={onSubmit}
    />,
  );
  return onSubmit;
}

describe('StudentForm (create)', () => {
  it('shows the shared schema’s errors and focuses the first one', async () => {
    const onSubmit = setup(EMPTY_STUDENT);
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }));

    expect(await screen.findAllByText('Required.')).not.toHaveLength(0);
    expect(screen.getByText('Enter the date of birth.')).toBeInTheDocument();
    expect(screen.getByText('Choose a class.')).toBeInTheDocument();
    expect(screen.getByText('Choose a state.')).toBeInTheDocument();
    expect(screen.getByLabelText('First name')).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('explains a date typed the wrong way in DD/MM/YYYY terms', async () => {
    setup({ ...filled, dateOfBirth: '' });
    await userEvent.type(screen.getByLabelText('Date of birth'), '31/02/2013');
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
    expect(
      await screen.findByText('Enter a real date as DD/MM/YYYY, e.g. 14/03/2014.'),
    ).toBeInTheDocument();
  });

  it('rejects a phone number that is not a Nigerian mobile', async () => {
    setup({ ...filled, parentPhone: '' });
    await userEvent.type(screen.getByLabelText("Parent's phone number"), '0123');
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
    expect(
      await screen.findByText('Enter a Nigerian mobile number, e.g. 0803 123 4567.'),
    ).toBeInTheDocument();
  });

  it('needs a department for an SS class', async () => {
    const onSubmit = setup({ ...filled, classId: SS1 });
    expect(screen.getByText('Department')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
    expect(await screen.findByText('Choose a department for an SS class.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('hides the department for other classes and submits parsed values', async () => {
    const onSubmit = setup(filled);
    expect(screen.queryByText('Department')).not.toBeInTheDocument();
    expect(screen.getByText('Age 13')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
    await vi.waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          admissionNumber: 'ASA/2026/142',
          studentNumber: 'STU-142',
          parentPhone: '+2348031234567',
          middleName: null,
          residency: 'DAY',
          departmentId: null,
        }),
      ),
    );
  });

  it('puts a 409 duplicate on its field and focuses it', async () => {
    setup(
      filled,
      vi.fn(() =>
        Promise.reject(
          new ApiError({
            status: 409,
            code: 'DUPLICATE_FIELD',
            message: 'Another student already has this Admission Number.',
            details: [
              {
                path: ['admissionNumber'],
                message: 'Another student already has this Admission Number.',
              },
            ],
          }),
        ),
      ),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }));
    expect(
      await screen.findByText('Another student already has this Admission Number.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Admission Number')).toHaveFocus();
    expect(screen.queryByRole('alert')).toBeEmptyDOMElement();
  });
});
