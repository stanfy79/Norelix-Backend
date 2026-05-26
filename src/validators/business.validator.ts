import Joi from "joi";

const businessValidation = Joi.object({
  businessName: Joi.string().min(6).max(20).required().messages({
    "string.base": "Username must be a text",
    "string.empty": "Username cannot be empty",
    "string.min": "Username must be at least 6 characters",
    "string.max": "Username cannot exceed 20 characters",
    "any.required": "Username is required",
  }),
  businessLogo: Joi.string().messages({
    "string.base": "Logo must be a url",
  }),

  description: Joi.string().min(10).max(250).messages({
    "string.base": "Username must be a text",
    "string.empty": "Username cannot be empty",
    "string.min": "Username must be at least 10 characters",
    "string.max": "Username cannot exceed 250 characters",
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
