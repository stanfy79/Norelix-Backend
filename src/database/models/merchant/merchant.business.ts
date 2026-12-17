import mongoose, { Schema, Document } from 'mongoose';

const BusinessSchema = new Schema({
    ownerId: String,
    id: String,
    businessName: String,
    businessLogo: String,
    description: String,
    ownerWallet: String,
    secretKey: String,
    webhookSecretEncrypted: String,
    webhookUrl: String,
    apiKey: String,
    tags: String,
},
{
    timestamps: true
});

export const Business = mongoose.model("Businesses", BusinessSchema)
