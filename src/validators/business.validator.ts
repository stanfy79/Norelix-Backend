import Joi from "joi";

const businessValidation = Joi.object({
  businessName: Joi.string().min(6).max(20).required().messages({
    "string.base": "businessName must be a text",
    "string.empty": "businessName cannot be empty",
    "string.min": "businessName must be at least 6 characters",
    "string.max": "businessName cannot exceed 20 characters",
    "any.required": "businessName is required",
  }),
  businessLogo: Joi.string().messages({
    "string.base": "Logo must be a url",
  }),

  description: Joi.string().min(10).max(250).messages({
    "string.base": "description must be a text",
    "string.empty": "description cannot be empty",
    "string.min": "description must be at least 10 characters",
    "string.max": "description cannot exceed 250 characters",
  }),

  ownerId: Joi.string().messages({
    "string.base": "ID must be must be a string",
  }),

  ownerWallet: Joi.string().messages({
    "string.base": "Wallet must be a string",
  }),

  tags: Joi.string().messages({
    "string.base": "Tag must be a text",
  }),
});

export { businessValidation };
