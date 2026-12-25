import {
  isUUID,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';

/**
 * Valida el parámetro de consulta unitId: acepta 'none' o un UUID v4 válido.
 */
export function IsUnitFilter(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isUnitFilter',
      target: object.constructor,
      propertyName,
      options: {
        message: 'unitId debe ser un UUID v4 válido o "none"',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          if (value === 'none') return true;
          return isUUID(value, '4');
        },
      },
    });
  };
}
