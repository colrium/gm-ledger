import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import { Chess } from 'chess.js';

export function IsFEN(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isFen',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          try {
            new Chess(value);
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage() {
          return 'value must be a valid FEN string';
        },
      },
    });
  };
}
