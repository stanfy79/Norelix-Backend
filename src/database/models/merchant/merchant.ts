import mongoose, { Schema, Document } from 'mongoose';


const LinkedAccountSchema = new Schema({
  address: { type: String, required: true },
  type: { type: String, enum: ['email', 'wallet'], required: true },
  verifiedAt: { type: Date },
  firstVerifiedAt: { type: Date },
  latestVerifiedAt: { type: Date },
  imported: { type: Boolean },
  delegated: { type: Boolean },
  chainType: { type: String },
  chainId: { type: String },
  walletClient: { type: String },
  walletClientType: { type: String },
  connectorType: { type: String },
  recoveryMethod: { type: String },
  walletIndex: { type: Number }
}, { _id: false });

const UserSchema = new Schema({
  id: { type: String, required: true, unique: true },
  firstName: String,
  lastName: String,
  logoUrl: String,
  createdAt: { type: Date, default: Date.now },
  linkedAccounts: [LinkedAccountSchema],
  email: {
    address: { type: String }
  },
  wallet: {
    address: { type: String },
    chainType: { type: String },
    chainId: { type: String },
    walletClient: { type: String },
    walletClientType: { type: String },
    connectorType: { type: String },
    imported: { type: Boolean },
    delegated: { type: Boolean },
    walletIndex: { type: Number }
  },
  delegatedWallets: { type: Array, default: [] },
  mfaMethods: { type: Array, default: [] },
  hasAcceptedTerms: { type: Boolean, default: false },
  isGuest: { type: Boolean, default: false }
}, {
  timestamps: true
});

export const User = mongoose.model('User', UserSchema);