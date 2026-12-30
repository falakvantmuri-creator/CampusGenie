import { useCallback, useState } from 'react';
import type { FieldErrors, ValidationResult } from '@/src/utils/validation';

export function useFormValidation<TValues extends Record<string, string>>(
  initialValues: TValues,
  validator: (values: TValues) => ValidationResult<Extract<keyof TValues, string>>,
) {
  const [values, setValues] = useState<TValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors<Extract<keyof TValues, string>>>({});

  const setField = useCallback(
    <K extends Extract<keyof TValues, string>>(field: K, value: string) => {
      setValues((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    },
    [],
  );

  const validate = useCallback((): boolean => {
    const result = validator(values);
    setErrors(result.errors);
    return result.valid;
  }, [validator, values]);

  const reset = useCallback(
    (nextValues: TValues = initialValues) => {
      setValues(nextValues);
      setErrors({});
    },
    [initialValues],
  );

  return {
    values,
    errors,
    setField,
    setErrors,
    validate,
    reset,
  };
}
