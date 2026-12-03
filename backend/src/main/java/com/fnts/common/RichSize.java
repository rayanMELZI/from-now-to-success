package com.fnts.common;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

/**
 * Caps a formatted string by the characters it shows: its formatting marks do
 * not count. {@code stored} still bounds the whole string, marks included.
 */
@Documented
@Constraint(validatedBy = RichSize.Validator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT, ElementType.TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface RichSize {

    /** Characters shown at most. */
    int max();

    /** Length of the stored string at most, formatting included. */
    int stored();

    String message() default "is too long";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<RichSize, String> {
        private int max;
        private int stored;

        @Override
        public void initialize(RichSize annotation) {
            max = annotation.max();
            stored = annotation.stored();
        }

        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return value == null || (value.length() <= stored && RichText.visibleLength(value) <= max);
        }
    }
}
