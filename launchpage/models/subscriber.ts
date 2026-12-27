import mongoose, { type InferSchemaType, type Model } from "mongoose"

const { model, models, Schema } = mongoose

/* A place on the waitlist. MongoDB gives _id; timestamps gives createdAt and updatedAt. */
export const subscriberSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    timezone: { type: String, required: true, maxlength: 64 },
    /* From the connection when they joined. Older entries have none: the time zone stands in. */
    country: { type: String, maxlength: 2 },
    /* When the invite email was sent: set by whatever sends it. The dashboard only reads it. */
    invitedAt: { type: Date },
    /* The order they joined in: 1 to 100 are the first hundred. */
    seat: { type: Number, required: true, unique: true },
  },
  { timestamps: true, versionKey: false }
)

export type Subscriber = InferSchemaType<typeof subscriberSchema>

/* The dev server keeps models between edits: drop the old one so a changed schema is used. */
if (process.env.NODE_ENV === "development" && models.Subscriber) mongoose.deleteModel("Subscriber")

export const SubscriberModel = (models.Subscriber as Model<Subscriber>) ?? model<Subscriber>("Subscriber", subscriberSchema)
