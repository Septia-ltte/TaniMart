import multer from "multer";

const storage = multer.memoryStorage();

export const uploadSingleImage = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024, //mak 5mb
    },

    fileFilter: (req, file, cb) => {
        console.log("FILE NAME:", file.originalname);
        console.log("MIME TYPE:", file.mimetype);

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/jpg",
        ];

        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Format file harus JPG, JPEG, atau PNG"));
        }
    }
}).single("image");

