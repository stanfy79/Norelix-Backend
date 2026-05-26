import bcrypt from "bcryptjs";

const encrypt = async (sKey: string) => {
    const salt = await bcrypt.genSalt(10);
    const hashSecret = await bcrypt.hash(sKey, salt);

    return hashSecret;
}

const compareHash = async (skey: any, hashedSecret: any) => {
    const validateSecret = await bcrypt.compare(skey, hashedSecret);

    return validateSecret;
}

export {encrypt, compareHash}